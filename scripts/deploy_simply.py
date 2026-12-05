"""Upload a tested static build to a dedicated Simply.com folder over FTPS."""

import ftplib
import hashlib
import io
import os
from pathlib import Path, PurePosixPath
import re
import ssl
import sys
import urllib.request
import uuid


SITE_URL = "https://github-radar.vindshoej.dk/"


def remote_directory(value):
    # Require an explicit, dedicated folder, never the main website or FTP root.
    parts = value.strip("/").split("/")
    if (
        not value.startswith("/")
        or parts[-1] != "github-radar"
        or any(not re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_.-]*", p) for p in parts)
    ):
        raise ValueError("Set SIMPLY_REMOTE_DIR to the existing dedicated /.../github-radar folder.")
    return "/" + "/".join(parts)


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


def fetch_index():
    request = urllib.request.Request(
        SITE_URL + "?deployment=" + uuid.uuid4().hex,
        headers={"Cache-Control": "no-cache"},
    )
    with urllib.request.urlopen(request, timeout=30, context=ssl.create_default_context()) as response:
        if response.status != 200 or response.url.split("?", 1)[0] != SITE_URL:
            raise ValueError("The public HTTPS hostname must serve the site directly.")
        return response.read()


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
        with (root / relative).open("rb") as source:
            ftp.storbinary("STOR " + temporary, source)
        # If rename-overwrite is unsupported, fail and leave the live file intact.
        ftp.rename(temporary, relative)

    downloaded = io.BytesIO()
    ftp.retrbinary("RETR index.html", downloaded.write)
    if downloaded.getvalue() != (root / "index.html").read_bytes():
        raise ValueError("The uploaded index failed verification.")


def main():
    username = os.environ.get("SIMPLY_FTP_USERNAME", "")
    ftp_password = os.environ.get("SIMPLY_FTP_PASSWORD", "")
    if not username or not ftp_password:
        raise ValueError("Configure the production environment FTPS secrets before deployment.")
    target = remote_directory(os.environ.get("SIMPLY_REMOTE_DIR", ""))
    root = Path("dist")
    files = build_files(root)
    # Refuse to upload while the intended public hostname has invalid HTTPS.
    fetch_index()
    with ftplib.FTP_TLS(context=ssl.create_default_context(), timeout=30) as ftp:
        ftp.connect("ftp.simply.com", 21)
        ftp.login(username, ftp_password)
        ftp.prot_p()  # Encrypt the data connection as well as credentials.
        ftp.set_pasv(True)
        upload_build(ftp, root, target, files)
    if hashlib.sha256(fetch_index()).digest() != hashlib.sha256((root / "index.html").read_bytes()).digest():
        raise ValueError("The public HTTPS site does not match the deployed build.")
    print("Deployed and verified the tested build at " + SITE_URL)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        # Provider errors can contain account details. Never log exception bodies.
        print("Deployment failed. Check production settings, the dedicated folder, FTPS access, and HTTPS. No credential details were logged.", file=sys.stderr)
        sys.exit(1)
