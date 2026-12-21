-- Apply as the owner of the isolated preview database.
BEGIN;
CREATE SCHEMA IF NOT EXISTS blog_content;
REVOKE ALL ON SCHEMA blog_content FROM PUBLIC;
CREATE TABLE IF NOT EXISTS blog_content.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 100)
);
CREATE TABLE IF NOT EXISTS blog_content.tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 100)
);
CREATE TABLE IF NOT EXISTS blog_content.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (length(btrim(slug)) BETWEEN 1 AND 255),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 500),
  summary text,
  content text NOT NULL,
  category_id uuid REFERENCES blog_content.categories(id),
  cover_image text,
  read_time integer CHECK (read_time >= 0),
  published boolean NOT NULL DEFAULT false,
  featured boolean NOT NULL DEFAULT false CHECK (NOT featured OR published),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  origin text NOT NULL DEFAULT 'preview' CHECK (origin IN ('supabase','markdown','preview'))
);
CREATE UNIQUE INDEX IF NOT EXISTS posts_one_featured ON blog_content.posts(featured) WHERE featured;
CREATE INDEX IF NOT EXISTS posts_visible ON blog_content.posts(published, updated_at DESC);
CREATE INDEX IF NOT EXISTS posts_category ON blog_content.posts(category_id);
CREATE TABLE IF NOT EXISTS blog_content.post_tags (
  post_id uuid NOT NULL REFERENCES blog_content.posts(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES blog_content.tags(id),
  position integer NOT NULL CHECK (position >= 0),
  PRIMARY KEY (post_id, tag_id),
  UNIQUE (post_id, position)
);
CREATE INDEX IF NOT EXISTS post_tags_tag ON blog_content.post_tags(tag_id);
CREATE OR REPLACE VIEW blog_content.post_details WITH (security_invoker=true) AS
  SELECT p.id,p.slug,p.title,p.summary,p.content,coalesce(c.name,'') AS category,
    ARRAY(SELECT t.name FROM blog_content.post_tags pt JOIN blog_content.tags t ON t.id=pt.tag_id
          WHERE pt.post_id=p.id ORDER BY pt.position) AS tags,
    p.cover_image,p.read_time,p.published,p.created_at,p.updated_at,p.featured,p.origin
  FROM blog_content.posts p LEFT JOIN blog_content.categories c ON c.id=p.category_id;
GRANT USAGE ON SCHEMA blog_content TO blogauth;
GRANT SELECT,INSERT,UPDATE,DELETE ON blog_content.categories,blog_content.tags,blog_content.posts,blog_content.post_tags TO blogauth;
GRANT SELECT ON blog_content.post_details TO blogauth;
COMMIT;
