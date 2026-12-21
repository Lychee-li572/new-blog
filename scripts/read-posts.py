"""Convert the Supabase dashboard CSV and the site's Markdown posts to JSON on stdout."""
import csv
import json
import re
import sys
import uuid
from pathlib import Path

csv.field_size_limit(8 * 1024 * 1024)
with open(sys.argv[1], encoding="utf-8-sig", newline="") as source:
    posts = list(csv.DictReader(source))
expected = set("id slug title summary content category tags cover_image read_time published created_at updated_at featured".split())
if not posts or any(set(p) != expected for p in posts):
    raise ValueError("Unexpected posts export")
for post in posts:
    for key in ("published", "featured"):
        post[key] = {"true": True, "false": False}[post[key]]
    post["read_time"] = int(post["read_time"]) if post["read_time"] else None
    post["tags"] = json.loads(post["tags"] or "[]")
    if not isinstance(post["tags"], list) or not all(isinstance(t, str) for t in post["tags"]):
        raise ValueError("Invalid tags")
    # Dashboard CSV does not distinguish NULL from ''. Checked in the source table.
    post["cover_image"] = post["cover_image"] or None
    post["origin"] = "supabase"

slugs = {post["slug"] for post in posts}
for path in sorted((Path(__file__).resolve().parents[1] / "src/content/blog").glob("*.md")):
    if path.stem in slugs:
        raise ValueError("Local and Supabase slugs overlap. Review before importing.")
    raw = path.read_text(encoding="utf-8")
    match = re.match(r"^---\n([\s\S]*?)\n---\n", raw)
    if not match:
        raise ValueError("Missing Markdown frontmatter")
    fields = dict(re.findall(r"^(\w+):[ \t]*(.+)$", match[1], re.M))
    body = raw[match.end():].strip()
    stamp = fields["date"] + "T00:00:00Z"
    tags = fields.get("tags", "[]")
    if not (tags.startswith("[") and tags.endswith("]")):
        raise ValueError("Invalid Markdown tags")
    posts.append(dict(
        id=str(uuid.uuid5(uuid.NAMESPACE_URL, "new-blog/markdown/" + path.stem)),
        slug=path.stem, title=fields.get("title", path.stem), summary=fields.get("summary", body[:120]),
        content=body, category=fields.get("category", ""), cover_image=None, read_time=None,
        tags=[s.strip().strip('"') for s in tags[1:-1].split(",") if s.strip()],
        created_at=stamp, updated_at=stamp, published=True, featured=False, origin="markdown"))
json.dump(posts, sys.stdout, ensure_ascii=False)
