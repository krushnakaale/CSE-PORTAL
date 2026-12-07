from fastapi import APIRouter
from app.api.v1 import (
    academic,
    administration,
    academics_admin,
    auth,
    bulk_management,
    communication,
    content,
    events,
    health,
    integrations,
    media,
    system_settings,
    users,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(content.router)
api_router.include_router(users.router)
api_router.include_router(academics_admin.router)
api_router.include_router(bulk_management.router)
api_router.include_router(academic.router)
api_router.include_router(administration.router)
api_router.include_router(events.router)
api_router.include_router(media.router)
api_router.include_router(communication.router)
api_router.include_router(integrations.router)
api_router.include_router(system_settings.router)
