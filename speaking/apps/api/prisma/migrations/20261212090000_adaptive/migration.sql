CREATE TABLE adaptive_plans (
 id text PRIMARY KEY, room text NOT NULL, title text NOT NULL, steps jsonb NOT NULL,
 created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX adaptive_room ON adaptive_plans(room);
CREATE TABLE adaptive_records (
 plan text NOT NULL REFERENCES adaptive_plans(id), learner text NOT NULL,
 name text NOT NULL, history jsonb NOT NULL DEFAULT '[]', advice jsonb NOT NULL DEFAULT '[]',
 lease timestamptz, opened integer NOT NULL DEFAULT 0, version integer NOT NULL DEFAULT 0,
 PRIMARY KEY(plan, learner)
);
