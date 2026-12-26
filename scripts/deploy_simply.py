"""Upload a tested static build to a dedicated Simply.com folder over FTPS."""

import ftplib
import argparse
import hashlib
import io
import os
from pathlib import Path, PurePosixPath
import re
import ssl
import sys
import urllib.request
import uuid


SITES = {
    "TEST": "test-github-radar",
    "PROD": "github-radar",
}


def deployment_target(environment, directory):
    folder = SITES.get(environment)
    if not folder or directory not in ("/" + folder, "/" + folder + "/"):
        raise ValueError("Check RADAR_TARGET and SIMPLY_REMOTE_DIR.")
    return "/" + folder, f"https://{folder}.vindshoej.dk/"


def build_files(root):
    if not (root / "index.html").is_file() or not (root / "assets").is_dir():
        raise ValueError("The tested dist build is missing index.html or assets/.")
    files = []
    for path in root.rglob("*"):
        relative = path.relative_to(root)
        if path.is_symlink() or any(p.startswith(".") for p in relative.parts):
            raise ValueError("The build contains a hidden path or symbolic link.")
        if path.is_file():
            if not all(re.fullmatch(r"[A-Za-z0-9_.-]+", p) for p in relative.parts):
                raise ValueError("The build contains an unsupported file name.")
            files.append(relative.as_posix())
    # Vite hashes assets. Keep old assets for open tabs; replace HTML last.
    return sorted(files, key=lambda p: (p == "index.html", p))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("The public HTTPS hostname must not redirect.")


CSP_CONFIG = Path(__file__).resolve().parents[1] / "deploy/simply/radar-csp.conf"


class ContentSecurityPolicyError(ValueError):
    pass


def verify_content_security_policy(headers):
    # Proxies may combine multiple enforcing CSP fields into a comma-separated list.
    directive = re.search(
        r'^\s*Header always add Content-Security-Policy "([^"\n]+)"$',
        CSP_CONFIG.read_text(encoding="utf-8"), re.MULTILINE,
    )
    if not directive:
        raise ContentSecurityPolicyError("Invalid repository CSP configuration.")
    policies = headers.get_all("Content-Security-Policy", [])
    if not any(directive[1] == policy.strip() for value in policies for policy in value.split(",")):
        raise ContentSecurityPolicyError(
            "Install the block from deploy/simply/radar-csp.conf in the Radar subdomain's .htaccess."
        )


def fetch_public_file(site_url, relative="", *, require_csp=False):
    expected_url = site_url + relative
    request = urllib.request.Request(
        expected_url + "?deployment=" + uuid.uuid4().hex,
        headers={"Cache-Control": "no-cache"},
    )
    opener = urllib.request.build_opener(
        urllib.request.HTTPSHandler(context=ssl.create_default_context()), NoRedirect()
    )
    with opener.open(request, timeout=30) as response:
        if response.status != 200 or response.url.split("?", 1)[0] != expected_url:
            raise ValueError("The public HTTPS hostname must serve the site directly.")
        if require_csp:
            verify_content_security_policy(response.headers)
        return response.read()


def fetch_index(site_url):
    return fetch_public_file(site_url, require_csp=True)


def verify_target_mapping(ftp, target, site_url):
    ftp.cwd(target)
    probe = "radar-target-check-" + uuid.uuid4().hex + ".txt"
    content = uuid.uuid4().hex.encode("ascii")
    try:
        ftp.storbinary("STOR " + probe, io.BytesIO(content))
        if fetch_public_file(site_url, probe) != content:
            raise ValueError("The FTP folder does not map to the intended HTTPS hostname.")
    finally:
        # Only this new random probe is removed; no live build is touched.
        ftp.delete(probe)


def upload_build(ftp, root, target, files):
    # The target must already exist. Never create a guessed subdomain folder.
    ftp.cwd(target)
    existing_directories = {"."}
    for relative in files:
        parent = PurePosixPath(relative).parent
        for directory in reversed([parent, *parent.parents]):
            name = directory.as_posix()
            if name in existing_directories:
                continue
            try:
                ftp.mkd(name)
            except ftplib.error_perm:
                # Distinguish an existing directory from a permission failure.
                ftp.cwd(target + "/" + name)
                ftp.cwd(target)
            existing_directories.add(name)
        temporary = str(parent / ("radar-upload-" + uuid.uuid4().hex + ".tmp"))
        try:
            with (root / relative).open("rb") as source:
                ftp.storbinary("STOR " + temporary, source)
            # If rename-overwrite is unsupported, leave the live file intact.
            ftp.rename(temporary, relative)
        except Exception:
            try:
                # Remove only this attempt's staging file, never live files.
                ftp.delete(temporary)
            except Exception:
                pass  # A broken connection can also prevent best-effort cleanup.
            raise

    downloaded = io.BytesIO()
    ftp.retrbinary("RETR index.html", downloaded.write)
    if downloaded.getvalue() != (root / "index.html").read_bytes():
        raise ValueError("The uploaded index failed verification.")


def main(check_build=False):
    root = Path("dist")
    files = build_files(root)
    if check_build:
        print("Build file validation passed; no credentials or network access required.")
        return
    print("Checking deployment settings", flush=True)
    username = os.environ.get("SIMPLY_FTP_USERNAME", "")
    ftp_password = os.environ.get("SIMPLY_FTP_PASSWORD", "")
    if not username or not ftp_password:
        raise ValueError("Configure the deployment environment FTPS secrets before deployment.")
    environment = os.environ.get("RADAR_TARGET")
    target, site_url = deployment_target(environment, os.environ.get("SIMPLY_REMOTE_DIR"))
    if environment == "PROD":
        # A later TEST deployment may have replaced what the reviewer saw.
        _, test_url = deployment_target("TEST", "/test-github-radar")
        print("Checking the approved TEST build", flush=True)
        if fetch_index(test_url) != (root / "index.html").read_bytes():
            raise ValueError("TEST no longer serves this build.")
    # Refuse to upload while the intended public hostname has invalid HTTPS.
    print("Checking public HTTPS and content security policy", flush=True)
    fetch_index(site_url)
    with ftplib.FTP_TLS(context=ssl.create_default_context(), timeout=30) as ftp:
        print("Opening FTPS connection", flush=True)
        ftp.connect("ftp.simply.com", 21)
        print("Authenticating with Simply.com", flush=True)
        ftp.login(username, ftp_password)
        print("Securing the data channel", flush=True)
        ftp.prot_p()  # Encrypt the data connection as well as credentials.
        ftp.set_pasv(True)
        print("Verifying the folder via HTTPS probe", flush=True)
        verify_target_mapping(ftp, target, site_url)
        print("Uploading build and verifying FTPS copy", flush=True)
        upload_build(ftp, root, target, files)
    print("Verifying published HTML over HTTPS", flush=True)
    if hashlib.sha256(fetch_index(site_url)).digest() != hashlib.sha256((root / "index.html").read_bytes()).digest():
        raise ValueError("The public HTTPS site does not match the deployed build.")
    print("Deployed and verified the tested build at " + site_url)


if __name__ == "__main__":
    try:
        parser = argparse.ArgumentParser(description=__doc__)
        parser.add_argument("--check-build", action="store_true", help="Validate dist without credentials or network access")
        main(check_build=parser.parse_args().check_build)
    except ContentSecurityPolicyError as error:
        print(f"Deployment failed. {error}", file=sys.stderr)
        sys.exit(1)
    except Exception as error:
        # Provider errors can contain account details. Never log exception bodies.
        print(f"Deployment failed ({type(error).__name__}). Check the last step above.", file=sys.stderr)
        sys.exit(1)
