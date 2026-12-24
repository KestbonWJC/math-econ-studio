#!/usr/bin/env python3
"""
MathEcon Studio — Zero-Dependency Local Server Launcher
Run: python3 start.py [--port 8765] [--no-browser] [--host 0.0.0.0]
"""

import argparse
import functools
import http.server
import os
import socket
import socketserver
import threading
import webbrowser


class QuietCORSHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.html': 'text/html; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.svg': 'image/svg+xml',
    }

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def log_message(self, format, *args):
        pass


def find_free_port(preferred: int) -> int:
    for port in range(preferred, preferred + 40):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(('127.0.0.1', port))
                return port
            except OSError:
                continue
    return 0


def get_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(('8.8.8.8', 80))
            return s.getsockname()[0]
    except Exception:
        return '127.0.0.1'


def main():
    parser = argparse.ArgumentParser(description='Launch MathEcon Studio locally.')
    parser.add_argument('--port', type=int, default=8765, help='Preferred HTTP port (default: 8765)')
    parser.add_argument('--host', type=str, default='0.0.0.0', help='Bind host (default: 0.0.0.0 for LAN/iPad access)')
    parser.add_argument('--no-browser', action='store_true', help='Do not open browser automatically')
    args = parser.parse_args()

    root_dir = os.path.dirname(os.path.abspath(__file__))
    port = find_free_port(args.port)
    handler = functools.partial(QuietCORSHandler, directory=root_dir)

    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer((args.host, port), handler) as httpd:
        local_url = f'http://localhost:{port}/'
        lan_url = f'http://{get_lan_ip()}:{port}/'
        print('=' * 58)
        print('  MathEcon Studio is running!')
        print(f'  Local (Mac/PC):  {local_url}')
        print(f'  LAN (iPad):      {lan_url}')
        print('  Press Ctrl+C to stop.')
        print('=' * 58)

        if not args.no_browser:
            threading.Timer(0.4, lambda: webbrowser.open(local_url)).start()

        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print('\nServer stopped.')


if __name__ == '__main__':
    main()
