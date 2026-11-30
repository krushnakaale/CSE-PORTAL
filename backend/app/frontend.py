"""Serve the built Vite SPA behind FastAPI on a single HTTPS origin.

The development Vite server continues to run separately. This module only
registers static routes if frontend/dist exists (for example in Docker).
"""
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from app.core.config import ROOT_DIR

DIST_DIR = ROOT_DIR / 'frontend' / 'dist'


def register_frontend_routes(app: FastAPI) -> None:
    index = DIST_DIR / 'index.html'
    if not index.is_file():
        return

    assets = DIST_DIR / 'assets'
    if assets.is_dir():
        app.mount('/assets', StaticFiles(directory=str(assets)), name='frontend-assets')

    @app.get('/{requested_path:path}', include_in_schema=False)
    def frontend_route(requested_path: str):
        # Never turn missing API endpoints into successful HTML responses.
        if requested_path == 'api' or requested_path.startswith('api/'):
            raise HTTPException(status_code=404, detail='API route not found')

        root = DIST_DIR.resolve()
        target = (root / requested_path).resolve()
        if not target.is_relative_to(root):
            raise HTTPException(status_code=404, detail='File not found')

        if target.is_file():
            return FileResponse(str(target))

        # Unknown asset paths must remain 404; only route-like URLs use SPA fallback.
        if Path(requested_path).suffix:
            raise HTTPException(status_code=404, detail='File not found')
        return FileResponse(str(index))
