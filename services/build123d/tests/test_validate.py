import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_validate_valid_code():
    """Test that valid build123d code returns success"""
    response = client.post("/validate", json={
        "code": """
with BuildPart() as part:
    Box(10, 10, 10)
root_part = part.part
"""
    })
    assert response.status_code == 200
    data = response.json()
    assert data["success"] == True

def test_validate_invalid_code():
    """Test that invalid code returns error"""
    response = client.post("/validate", json={
        "code": "InvalidFunction()"
    })
    assert response.status_code == 200
    data = response.json()
    assert data["success"] == False
    assert "error" in data
    assert len(data["error"]) > 0

def test_validate_syntax_error():
    """Test that syntax errors are caught"""
    response = client.post("/validate", json={
        "code": "def broken("
    })
    assert response.status_code == 200
    data = response.json()
    assert data["success"] == False
    assert "SyntaxError" in data["error"]

def test_validate_empty_code():
    """Test that empty code validates successfully"""
    response = client.post("/validate", json={
        "code": ""
    })
    assert response.status_code == 200
    data = response.json()
    assert data["success"] == True
