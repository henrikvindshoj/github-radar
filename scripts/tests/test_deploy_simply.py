from email.message import Message
import ftplib
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location("deploy", Path(__file__).parents[1] / "deploy_simply.py")
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)


class FakeFTP:
    def __init__(self):
        self.files = {"assets/old.js": b"old build", ".htaccess": b"host settings"}
        self.renames = []
        self.directories = {"/github-radar", "/github-radar/assets"}

    def cwd(self, path):
        if path not in self.directories:
            raise ftplib.error_perm("550 missing directory")

    def mkd(self, path):
        if "/github-radar/" + path in self.directories:
            raise ftplib.error_perm("550 already exists")
        self.directories.add("/github-radar/" + path)

    def storbinary(self, command, source):
        self.files[command.removeprefix("STOR ")] = source.read()

    def rename(self, source, target):
        self.renames.append(target)
        self.files[target] = self.files.pop(source)

    def retrbinary(self, command, callback):
        callback(self.files[command.removeprefix("RETR ")])

    def delete(self, path):
        self.files.pop(path, None)


class DeploymentTests(unittest.TestCase):
    def make_build(self, root):
        (root / "assets").mkdir()
        (root / "assets/new.js").write_bytes(b"new build")
        (root / "index.html").write_bytes(b"<html>new build</html>")
        (root / "radar.svg").write_bytes(b"icon")

    def test_target_is_explicit_and_isolated(self):
        for env, folder in [("TEST", "test-github-radar"), ("PROD", "github-radar")]:
            for suffix in ("", "/"):
                self.assertEqual(deploy.deployment_target(env, "/" + folder + suffix),
                                 ("/" + folder, "https://" + folder + ".vindshoej.dk/"))
            other = "/github-radar" if env == "TEST" else "/test-github-radar"
            for value in ["", "/", "/public_html", other, folder, "/../" + folder, "/x/" + folder]:
                with self.subTest(env=env, value=value), self.assertRaises(ValueError):
                    deploy.deployment_target(env, value)
        for env in [None, "", "staging"]:
            with self.assertRaises(ValueError):
                deploy.deployment_target(env, "/github-radar")

    def test_prod_refuses_replaced_test_build_before_ftp(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_build(root)
            settings = {"SIMPLY_FTP_USERNAME": "example", "SIMPLY_FTP_PASSWORD": "example",
                        "SIMPLY_REMOTE_DIR": "/github-radar/", "RADAR_TARGET": "PROD"}
            with patch.dict("os.environ", settings), patch.object(deploy, "Path", return_value=root), \
                    patch.object(deploy, "fetch_index", return_value=b"other") as fetch, \
                    patch.object(deploy.ftplib, "FTP_TLS") as ftp:
                with self.assertRaisesRegex(ValueError, "TEST no longer"):
                    deploy.main()
                fetch.assert_called_once_with("https://test-github-radar.vindshoej.dk/")
                ftp.assert_not_called()

    def test_uploads_html_last_and_preserves_old_assets_and_host_settings(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_build(root)
            ftp = FakeFTP()
            deploy.upload_build(ftp, root, "/github-radar", deploy.build_files(root))
            self.assertEqual(ftp.renames[-1], "index.html")
            self.assertEqual(ftp.files["index.html"], (root / "index.html").read_bytes())
            self.assertEqual(ftp.files["assets/old.js"], b"old build")
            self.assertEqual(ftp.files[".htaccess"], b"host settings")
            self.assertFalse(any("radar-upload-" in name for name in ftp.files))

    def test_failed_asset_upload_leaves_live_html_intact(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_build(root)
            ftp = FakeFTP()
            ftp.files["index.html"] = b"old index"
            with patch.object(ftp, "storbinary", side_effect=OSError("connection lost")):
                with self.assertRaises(OSError):
                    deploy.upload_build(ftp, root, "/github-radar", deploy.build_files(root))
            self.assertEqual(ftp.files["index.html"], b"old index")

    def test_missing_target_fails_before_upload(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_build(root)
            ftp = FakeFTP()
            with self.assertRaises(ftplib.error_perm):
                deploy.upload_build(ftp, root, "/missing/github-radar", deploy.build_files(root))
            self.assertEqual(ftp.renames, [])

    def test_failed_rename_cleans_only_its_staging_file(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_build(root)
            ftp = FakeFTP()
            ftp.files["index.html"] = b"old index"
            before = dict(ftp.files)
            with patch.object(ftp, "rename", side_effect=ftplib.error_perm("550 rename denied")):
                with self.assertRaises(ftplib.error_perm):
                    deploy.upload_build(ftp, root, "/github-radar", deploy.build_files(root))
            self.assertEqual(ftp.files, before)

    def test_cleanup_failure_does_not_mask_original_upload_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_build(root)
            ftp = FakeFTP()
            with patch.object(ftp, "storbinary", side_effect=OSError("upload failed")), patch.object(ftp, "delete", side_effect=OSError("cleanup failed")):
                with self.assertRaisesRegex(OSError, "upload failed"):
                    deploy.upload_build(ftp, root, "/github-radar", deploy.build_files(root))

    def test_hidden_files_and_symlinks_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_build(root)
            (root / ".env").write_text("not for upload")
            with self.assertRaises(ValueError):
                deploy.build_files(root)
            (root / ".env").unlink()
            (root / "linked.js").symlink_to(root / "assets/new.js")
            with self.assertRaises(ValueError):
                deploy.build_files(root)

    def test_failed_https_preflight_never_connects_to_ftp(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_build(root)
            with patch.dict("os.environ", {"SIMPLY_FTP_USERNAME": "example", "SIMPLY_FTP_PASSWORD": "example", "SIMPLY_REMOTE_DIR": "/test-github-radar", "RADAR_TARGET": "TEST"}), patch.object(deploy, "Path", return_value=root), patch.object(deploy, "fetch_index", side_effect=OSError("invalid certificate")), patch.object(deploy.ftplib, "FTP_TLS") as ftp:
                with self.assertRaises(OSError):
                    deploy.main()
                ftp.assert_not_called()

    def test_build_validation_needs_no_credentials_or_network(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.make_build(root)
            with patch.dict("os.environ", {}, clear=True), patch.object(deploy, "Path", return_value=root), patch.object(deploy, "fetch_index") as fetch, patch.object(deploy.ftplib, "FTP_TLS") as ftp:
                deploy.main(check_build=True)
                fetch.assert_not_called()
                ftp.assert_not_called()
                (root / ".env").write_text("not for upload")
                with self.assertRaises(ValueError):
                    deploy.main(check_build=True)

    def test_index_requires_enforcing_csp_but_mapping_probe_does_not(self):
        headers = Message()
        policy = (
            "default-src 'none'; script-src 'self'; style-src 'self'; "
            "img-src 'self' https://avatars.githubusercontent.com; connect-src https://api.github.com; "
            "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
        )
        with patch.object(deploy.urllib.request, "build_opener") as build_opener:
            response = build_opener.return_value.open.return_value.__enter__.return_value
            response.status = 200
            response.url = "https://github-radar.vindshoej.dk/"
            response.headers = headers
            response.read.return_value = b"contents"
            headers["Content-Security-Policy-Report-Only"] = policy
            headers["Content-Security-Policy"] = "default-src *"
            with self.assertRaises(deploy.ContentSecurityPolicyError):
                deploy.fetch_index("https://github-radar.vindshoej.dk/")
            # A second enforcing policy can coexist with existing hosting rules.
            headers["Content-Security-Policy"] = "object-src 'none', " + policy
            self.assertEqual(deploy.fetch_index("https://github-radar.vindshoej.dk/"), b"contents")
            del headers["Content-Security-Policy"]
            response.url += "probe.txt"
            self.assertEqual(deploy.fetch_public_file("https://github-radar.vindshoej.dk/", "probe.txt"), b"contents")

    def test_redirect_handler_rejects_redirect_before_following(self):
        handler = deploy.NoRedirect()
        for destination in ["https://other.example/", "http://github-radar.vindshoej.dk/", "https://github-radar.vindshoej.dk/"]:
            with self.subTest(destination=destination), self.assertRaises(ValueError):
                handler.redirect_request(None, None, 302, "Found", {}, destination)

    def test_target_mapping_probe_matches_https_and_is_removed(self):
        ftp = FakeFTP()
        before = dict(ftp.files)
        with patch.object(deploy, "fetch_public_file", side_effect=lambda url, path: ftp.files[path]) as fetch:
            deploy.verify_target_mapping(ftp, "/github-radar", "https://github-radar.vindshoej.dk/")
        self.assertTrue(fetch.call_args.args[1].startswith("radar-target-check-"))
        self.assertEqual(ftp.files, before)

    def test_wrong_target_mapping_preserves_live_files_and_removes_probe(self):
        ftp = FakeFTP()
        before = dict(ftp.files)
        with patch.object(deploy, "fetch_public_file", return_value=b"different folder"):
            with self.assertRaises(ValueError):
                deploy.verify_target_mapping(ftp, "/github-radar", "https://github-radar.vindshoej.dk/")
        self.assertEqual(ftp.files, before)
        self.assertEqual(ftp.renames, [])


if __name__ == "__main__":
    unittest.main()
