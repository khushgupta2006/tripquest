"""
auth.py — Google OAuth login/logout routes
"""
from flask import Blueprint, redirect, url_for, session, jsonify, request, current_app
from authlib.integrations.flask_client import OAuth

auth_blueprint = Blueprint("auth", __name__)
oauth = OAuth()


def init_oauth(app):
    oauth.init_app(app)
    oauth.register(
        name="google",
        client_id=app.config.get("GOOGLE_CLIENT_ID", ""),
        client_secret=app.config.get("GOOGLE_CLIENT_SECRET", ""),
        server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
        client_kwargs={"scope": "openid email profile"},
    )


@auth_blueprint.route("/login")
def login():
    if not current_app.config.get("GOOGLE_CLIENT_ID"):
        return "Google OAuth not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env", 500
    redirect_uri = url_for("auth.callback", _external=True)
    return oauth.google.authorize_redirect(redirect_uri)


@auth_blueprint.route("/callback")
def callback():
    token = oauth.google.authorize_access_token()
    info = token.get("userinfo") or {}
    if info.get("sub"):
        session["google_user"] = {
            "id":      info["sub"],
            "name":    info.get("name", "Traveller"),
            "email":   info.get("email", ""),
            "picture": info.get("picture", ""),
        }
        session.modified = True
    return redirect("/")


@auth_blueprint.route("/logout")
def logout():
    session.pop("google_user", None)
    session.modified = True
    return redirect("/")


@auth_blueprint.route("/user")
def current_user():
    user = session.get("google_user")
    if user:
        return jsonify({"logged_in": True, **user})
    return jsonify({"logged_in": False})
