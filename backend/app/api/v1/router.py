from fastapi import APIRouter
from app.api.v1 import (
    academic,
    auth,
    communication,
    content,
    events,
    health,
    integrations,
    media,
    themes,
    users,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(content.router)
api_router.include_router(users.router)
api_router.include_router(academic.router)
api_router.include_router(events.router)
api_router.include_router(media.router)
api_router.include_router(communication.router)
api_router.include_router(themes.router)
api_router.include_router(integrations.router)
