import gzip
import json
import sqlite3
import unicodedata
from pathlib import Path

SRC = Path("tools/raw-eswiktionary.jsonl.gz")
OUT = Path("resources/dict/dictionary.db")


def normalize_text(text: str) -> str:
    text = text.strip().lower()
    decomposed = unicodedata.normalize("NFD", text)
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def main() -> None:
    if not SRC.exists():
        raise FileNotFoundError(f"No se encontró el archivo: {SRC}")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    if OUT.exists():
        OUT.unlink()

    conn = sqlite3.connect(OUT)
    cur = conn.cursor()

    cur.execute("PRAGMA journal_mode = OFF;")
    cur.execute("PRAGMA synchronous = OFF;")
    cur.execute("PRAGMA temp_store = MEMORY;")

    cur.execute(
        """
        CREATE TABLE entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            word TEXT NOT NULL,
            word_norm TEXT NOT NULL,
            pos TEXT NOT NULL,
            definition TEXT NOT NULL
        )
        """
    )

    batch = []
    seen = set()
    total_lines = 0
    inserted = 0

    with gzip.open(SRC, "rt", encoding="utf-8", errors="replace") as fh:
        for line in fh:
            total_lines += 1
            line = line.strip()
            if not line:
                continue

            try:
                item = json.loads(line)
            except json.JSONDecodeError:
                continue

            # Filtra solo palabras en español
            if item.get("lang_code") != "es":
                continue

            word = (item.get("word") or "").strip()
            if not word or " " in word:
                continue

            pos = (item.get("pos") or "").strip()
            senses = item.get("senses") or []

            glosses = []
            for sense in senses:
                for g in sense.get("glosses") or []:
                    g_clean = " ".join(str(g).split())
                    if g_clean and g_clean not in glosses:
                        glosses.append(g_clean)
                if len(glosses) >= 4:
                    break

            if not glosses:
                continue

            definition = " | ".join(glosses[:4])
            word_lower = word.lower()
            word_norm = normalize_text(word_lower)

            key = (word_lower, pos, definition)
            if key in seen:
                continue
            seen.add(key)

            batch.append((word_lower, word_norm, pos, definition))

            if len(batch) >= 10000:
                cur.executemany(
                    "INSERT INTO entries (word, word_norm, pos, definition) VALUES (?, ?, ?, ?)",
                    batch,
                )
                inserted += len(batch)
                batch.clear()
                if inserted % 50000 == 0:
                    print(f"Insertadas {inserted} entradas (líneas leídas: {total_lines})...")

    if batch:
        cur.executemany(
            "INSERT INTO entries (word, word_norm, pos, definition) VALUES (?, ?, ?, ?)",
            batch,
        )
        inserted += len(batch)

    print("Creando índices y compactando base de datos...")
    cur.execute("CREATE INDEX idx_entries_word ON entries(word)")
    cur.execute("CREATE INDEX idx_entries_word_norm ON entries(word_norm)")
    conn.commit()
    cur.execute("VACUUM")
    conn.close()

    size_mb = OUT.stat().st_size / (1024 * 1024)
    print(f"Listo: {OUT} ({inserted} entradas, {size_mb:.1f} MB)")


if __name__ == "__main__":
    main()