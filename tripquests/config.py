import os
from dotenv import load_dotenv
load_dotenv()

class Config:
    NVIDIA_API_KEY  = os.getenv("NVIDIA_API_KEY", "")
    NVIDIA_MODEL    = "deepseek-ai/deepseek-v4-pro"
    MAX_TOKENS      = 16384

    WEATHER_API_KEY = os.getenv("WEATHER_API_KEY", "")
    ORS_API_KEY     = os.getenv("ORS_API_KEY", "")

    CSV_FILE_PATH        = os.path.join(os.path.dirname(__file__), "data", "locations.csv")
    ADMIN_PASSWORD       = os.getenv("ADMIN_PASSWORD", "")
    SECRET_KEY           = os.getenv("SECRET_KEY", "change-me-in-production")
    GOOGLE_CLIENT_ID     = os.getenv("GOOGLE_CLIENT_ID", "")
    GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")
    GOOGLE_MAPS_KEY      = os.getenv("GOOGLE_MAPS_KEY", "")
    PEXELS_API           = os.getenv("PEXELS_API", "")
    DEBUG           = False
    HOST            = "0.0.0.0"
    PORT            = 5000
