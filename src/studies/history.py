"""Dados do relatório (dia e período) e das tentativas. O front agrega; aqui só sai uma linha por Answer."""
import html
import re
import sqlite3

import pandas as pd

from studies import metrics, selection

TITLE_CHARS = 140


def question_title(prompt_html: str) -> str:
    """Começo do enunciado em texto puro, para reconhecer a Question numa lista."""
    text = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", prompt_html)).split())
    if len(text) <= TITLE_CHARS:
        return text
    return text[:TITLE_CHARS].rsplit(" ", 1)[0] + "…"


def _titles(conn: sqlite3.Connection, revision_ids: list[int]) -> dict[int, str]:
    out: dict[int, str] = {}
    for i in range(0, len(revision_ids), 500):  # em lotes: no Turso cada ida e volta custa caro
        chunk = revision_ids[i:i + 500]
        rows = conn.execute(
            f"SELECT id, prompt_html FROM question_revision WHERE id IN ({','.join('?' * len(chunk))})", chunk
        ).fetchall()
        out.update({r[0]: question_title(r[1]) for r in rows})
    return out


def _attempt_questions(conn: sqlite3.Connection, certification_id: int) -> dict[int, list]:
    """[question_id, section] de cada Attempt de Exam finalizado, na ordem da prova, com as puladas."""
    rows = conn.execute(
        """
        SELECT aq.attempt_id, r.question_id, s.name
        FROM attempt_question aq
        JOIN attempt at ON at.id = aq.attempt_id
        JOIN exam e ON e.id = at.exam_id JOIN course c ON c.id = e.course_id
        JOIN question_revision r ON r.id = aq.question_revision_id
        JOIN section s ON s.id = r.section_id
        WHERE at.kind = 'exam' AND at.state = 'finished' AND c.certification_id = ?
        ORDER BY aq.attempt_id, aq.position
        """,
        (certification_id,),
    ).fetchall()
    out: dict[int, list] = {}
    for attempt_id, question_id, section in rows:
        out.setdefault(attempt_id, []).append([question_id, section])
    return out


def history(conn: sqlite3.Connection, certification_id: int, now: pd.Timestamp | None = None) -> dict:
    """Answers, Attempts de Exam finalizados, fila de revisão e projeção de uma Certification.
    Answers de Exam mode em andamento ficam de fora: listar certa/errada entregaria o gabarito."""
    now = now or pd.Timestamp.now(tz=metrics.local_tz())
    df = metrics.answers_df(conn, certification_id)
    df = df[~((df["state"] == "in_progress") & (df["mode"] == "exam"))]
    scores = metrics.attempt_scores(conn, certification_id)
    queue = metrics.review_queue(df, metrics.consistency(df))

    last_revision = df.groupby("question_id")["question_revision_id"].last()  # df vem em ordem cronológica
    titles = _titles(conn, [int(r) for r in last_revision])
    last_section = df.groupby("question_id")["section"].last()
    questions = {int(q): {"title": titles[int(r)], "section": last_section[q]} for q, r in last_revision.items()}

    answers = [
        {"attempt_id": int(a.attempt_id), "question_id": int(a.question_id), "section": a.section,
         "correct": bool(a.is_correct), "confidence": None if pd.isna(a.confidence) else a.confidence,
         "seconds": None if pd.isna(a.time_seconds) else float(a.time_seconds), "day": a.answered_at.date().isoformat()}
        for a in df.itertuples()
    ]
    exam_questions = _attempt_questions(conn, certification_id)
    attempts = [
        {"id": int(s.attempt_id), "exam_id": int(s.exam_id), "title": s.exam_title, "mode": s.mode,
         "day": s.finished_at.date().isoformat(), "total": int(s.total), "correct": int(s.correct),
         "questions": exam_questions.get(int(s.attempt_id), [])}
        for s in scores.iloc[::-1].itertuples()  # mais recente primeiro
    ]
    return {
        "today": now.date().isoformat(),
        "answers": answers,
        "questions": questions,
        "attempts": attempts,
        "queue": metrics.json_records(queue),
        "review_counts": {f: len(selection.review_questions(conn, certification_id, f)) for f in ("any_wrong", "lucky_guess")},
        "projection": metrics.projection(scores),
        "readiness": metrics.readiness(scores),
    }
