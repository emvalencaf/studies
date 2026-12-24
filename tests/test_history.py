"""O relatório não depende do conteúdo da Udemy (data/ fica fora do git): a Certification aqui é montada na mão."""
import json

import pytest
from fastapi.testclient import TestClient

from studies import api, attempts, history
from studies.db import connect

H = {"Authorization": "Bearer segredo"}


@pytest.fixture
def conn():
    c = connect(":memory:", check_same_thread=False)
    c.execute("INSERT INTO certification (id, slug, name) VALUES (1, 'c', 'Cert')")
    c.execute("INSERT INTO course (id, certification_id, slug, udemy_course_id, url) VALUES (1, 1, 'curso', 1, 'u')")
    c.execute("INSERT INTO exam (id, course_id, position, title, udemy_version) VALUES (10, 1, 1, 'Simulado 1', 1)")
    c.execute("INSERT INTO section (id, certification_id, name) VALUES (1, 1, 'Domain 1: Dados')")
    for q in (1, 2, 3):
        c.execute("INSERT INTO question (id, course_id, exam_id, udemy_id) VALUES (?, 1, 10, ?)", (q, q))
        c.execute(
            "INSERT INTO question_revision (id, question_id, content_hash, assessment_type, section_id, prompt_html, "
            "explanation_html, options_json, correct_json, links_json, first_seen_at, last_seen_at) "
            "VALUES (?, ?, 'h', 'multiple-choice', 1, ?, 'e', ?, ?, '[]', 't', 't')",
            (q * 100, q, f"<p>Pergunta {q} &amp; mais</p>", json.dumps(["x", "y"]), json.dumps(["a"])))
    c.commit()
    return c


@pytest.fixture
def client(conn):
    with TestClient(api.create_app(conn, token="segredo")) as c:
        yield c


def answer(conn, attempt, question, right, confidence=None, seconds=None):
    attempts.record_answer(conn, attempt, question * 100, ["a" if right else "b"], confidence, time_seconds=seconds)


def test_title_is_plain_text_and_cut_at_a_word():
    assert history.question_title("<p>Um &amp; <b>dois</b></p>") == "Um & dois"
    long = history.question_title("palavra " * 40)
    assert long.endswith("…") and len(long) <= history.TITLE_CHARS + 1 and "palavr…" not in long


def test_history_lists_answers_and_finished_exams(conn, client):
    a = attempts.start_attempt(conn, 10)
    answer(conn, a, 1, True, "guess", 40)
    answer(conn, a, 2, False, "confident")
    attempts.finish_attempt(conn, a)

    d = client.get("/history/1", headers=H).json()
    assert [(x["question_id"], x["correct"], x["confidence"], x["seconds"]) for x in d["answers"]] == [
        (1, True, "guess", 40.0), (2, False, "confident", None)]
    assert d["answers"][0]["day"] == d["today"]
    assert d["questions"]["2"] == {"title": "Pergunta 2 & mais", "section": "Domain 1: Dados"}
    # a pulada entra no total
    assert [(x["id"], x["title"], x["correct"], x["total"]) for x in d["attempts"]] == [(a, "curso / Simulado 1", 1, 3)]
    assert d["attempts"][0]["questions"] == [[q, "Domain 1: Dados"] for q in (1, 2, 3)]
    assert d["review_counts"] == {"any_wrong": 1, "lucky_guess": 1}
    assert {q["question_id"] for q in d["queue"]} == {1, 2}
    assert d["projection"] is None and d["readiness"]["attempts"] == 1


def test_history_hides_answers_of_an_exam_mode_attempt_in_progress(conn, client):
    a = attempts.start_attempt(conn, 10, mode="exam")
    answer(conn, a, 1, False)
    d = client.get("/history/1", headers=H).json()
    assert d["answers"] == [] and d["questions"] == {} and d["queue"] == []
    attempts.finish_attempt(conn, a)
    assert len(client.get("/history/1", headers=H).json()["answers"]) == 1


def test_history_requires_token_and_handles_an_empty_certification(client):
    assert client.get("/history/1").status_code == 401
    d = client.get("/history/1", headers=H).json()
    assert d["answers"] == [] and d["attempts"] == [] and d["projection"] is None


def test_review_of_chosen_questions(conn, client):
    a = attempts.start_attempt(conn, 10)
    answer(conn, a, 1, False)
    answer(conn, a, 2, False)
    attempts.finish_attempt(conn, a)

    body = {"kind": "review", "certification_id": 1, "question_ids": [2, 1, 2, 3, 999]}
    r = client.post("/attempts", json=body, headers=H)
    assert r.status_code == 201
    # na ordem pedida, sem repetir, e sem o que nunca foi respondido
    assert [x["id"] for x in attempts.attempt_questions(conn, r.json()["attempt_id"])] == [200, 100]
    assert client.post("/attempts", json={**body, "question_ids": []}, headers=H).status_code == 409
