"""--host option: bind address, TrustedHost allow-list and LAN URLs (no real LAN binding)."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

import web_app
from web_app import allowed_hosts_for, build_parser, create_app, lan_urls

REAL_LOCAL_IPV4 = web_app.local_ipv4_addresses
LOCAL = ["localhost", "127.0.0.1", "[::1]", "testserver"]


class HostOptionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name)
        patcher_ips = patch("web_app.local_ipv4_addresses", return_value=["192.168.50.7", "10.0.0.9"])
        patcher_names = patch("web_app.local_hostnames", return_value=["music-pc", "music-pc.lan"])
        self.addCleanup(patcher_ips.stop)
        self.addCleanup(patcher_names.stop)
        patcher_ips.start()
        patcher_names.start()

    def tearDown(self):
        self.temp.cleanup()

    def get(self, app, host, path="/api/config"):
        with TestClient(app) as client:
            return client.get(path, headers={"host": host})

    def test_default_allowed_hosts_unchanged(self):
        self.assertEqual(allowed_hosts_for(), LOCAL)
        self.assertEqual(allowed_hosts_for("127.0.0.1"), LOCAL)
        self.assertEqual(allowed_hosts_for("localhost"), LOCAL)
        self.assertEqual(allowed_hosts_for("::1"), LOCAL)
        self.assertEqual(lan_urls("127.0.0.1", 8765), [])

    def test_default_app_rejects_lan_host(self):
        app = create_app(self.folder)
        self.assertEqual(self.get(app, "127.0.0.1:8765").status_code, 200)
        self.assertEqual(self.get(app, "localhost:8765").status_code, 200)
        self.assertEqual(self.get(app, "192.168.50.7:8765").status_code, 400)
        self.assertEqual(self.get(app, "music-pc:8765").status_code, 400)

    def test_wildcard_host_allows_hostnames_and_interface_ips(self):
        allowed = allowed_hosts_for("0.0.0.0")
        self.assertEqual(allowed[:len(LOCAL)], LOCAL)
        for name in ("music-pc", "music-pc.lan", "192.168.50.7", "10.0.0.9"):
            self.assertIn(name, allowed)
        self.assertEqual(lan_urls("0.0.0.0", 8765),
                         ["http://192.168.50.7:8765", "http://10.0.0.9:8765"])

    def test_specific_ip_allows_that_ip_and_loopback(self):
        allowed = allowed_hosts_for("192.168.50.7")
        self.assertEqual(allowed, LOCAL + ["192.168.50.7"])
        self.assertEqual(lan_urls("192.168.50.7", 8765), ["http://192.168.50.7:8765"])

    def test_lan_app_serves_lan_hosts(self):
        app = create_app(self.folder, "0.0.0.0")
        for host in ("192.168.50.7:8765", "music-pc:8765", "127.0.0.1:8765", "localhost"):
            self.assertEqual(self.get(app, host).status_code, 200, host)
        self.assertEqual(self.get(app, "192.168.50.7:8765", "/").status_code, 200)

    def test_untrusted_host_still_rejected(self):
        for bind in ("0.0.0.0", "192.168.50.7"):
            app = create_app(self.folder, bind)
            self.assertEqual(self.get(app, "evil.example.com").status_code, 400, bind)
            self.assertEqual(self.get(app, "192.168.50.99:8765").status_code, 400, bind)
        app = create_app(self.folder, "192.168.50.7")
        self.assertEqual(self.get(app, "10.0.0.9:8765").status_code, 400)

    def test_lan_origin_check_unchanged(self):
        app = create_app(self.folder, "0.0.0.0")
        with TestClient(app) as client:
            ok = client.get("/api/config", headers={"host": "192.168.50.7:8765",
                                                     "origin": "http://192.168.50.7:8765"})
            bad = client.get("/api/config", headers={"host": "192.168.50.7:8765",
                                                      "origin": "http://evil.example.com"})
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(bad.status_code, 403)

    def test_parser_host_default_and_override(self):
        args = build_parser().parse_args([])
        self.assertEqual(args.host, "127.0.0.1")
        self.assertEqual(args.port, 0)
        args = build_parser().parse_args(["--host", "0.0.0.0", "--port", "8765", "--no-browser"])
        self.assertEqual((args.host, args.port, args.no_browser), ("0.0.0.0", 8765, True))

    def test_local_ipv4_addresses_excludes_loopback(self):
        infos = [(None, None, None, "", ("127.0.0.1", 0)), (None, None, None, "", ("192.168.1.4", 0)),
                 (None, None, None, "", ("192.168.1.4", 0))]
        with patch("web_app.socket.getaddrinfo", return_value=infos):
            self.assertEqual(REAL_LOCAL_IPV4(), ["192.168.1.4"])
        with patch("web_app.socket.getaddrinfo", side_effect=OSError):
            self.assertEqual(REAL_LOCAL_IPV4(), [])


if __name__ == "__main__":
    unittest.main()
