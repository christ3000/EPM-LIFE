CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS regions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS assemblies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id UUID NOT NULL REFERENCES regions(id),
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (region_id, name),
  UNIQUE (id, region_id)
);

CREATE TABLE IF NOT EXISTS app_users (
  firebase_uid TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'treasurer', 'pastor', 'secretary', 'cac')),
  assembly_id UUID REFERENCES assemblies(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE app_users ADD COLUMN IF NOT EXISTS first_name TEXT;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS last_name TEXT;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS birth_date DATE;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS phone TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_app_users_email ON app_users (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_assemblies_id_region ON assemblies (id, region_id);

CREATE TABLE IF NOT EXISTS registration_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  birth_date DATE NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL CHECK (role IN ('treasurer', 'pastor', 'secretary', 'cac')),
  region_id UUID NOT NULL,
  assembly_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by TEXT REFERENCES app_users(firebase_uid),
  FOREIGN KEY (assembly_id, region_id) REFERENCES assemblies(id, region_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_registration_requests_active_email
  ON registration_requests (lower(email)) WHERE status IN ('pending', 'approved');
CREATE INDEX IF NOT EXISTS idx_registration_requests_pending
  ON registration_requests (requested_at) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS worship_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assembly_id UUID NOT NULL REFERENCES assemblies(id),
  service_date DATE NOT NULL,
  service_type TEXT NOT NULL CHECK (service_type IN ('Culte d’ensemble', 'Culte des jeunes', 'Culte des parents', 'Mercredi soir', 'Vendredi soir', 'Veillée de prière', 'Sainte-Cène', 'Spécial')),
  preacher TEXT,
  worship_leader TEXT,
  created_by TEXT NOT NULL REFERENCES app_users(firebase_uid),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (assembly_id, service_date, service_type)
);

CREATE TABLE IF NOT EXISTS attendance_counts (
  service_id UUID NOT NULL REFERENCES worship_services(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('Hommes', 'Jeunes hommes', 'Femmes', 'Enfants', 'Anciens', 'Autres')),
  count INTEGER NOT NULL CHECK (count >= 0),
  updated_by TEXT NOT NULL REFERENCES app_users(firebase_uid),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (service_id, category)
);

CREATE TABLE IF NOT EXISTS treasury_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assembly_id UUID NOT NULL REFERENCES assemblies(id),
  service_id UUID REFERENCES worship_services(id),
  entry_date DATE NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Offrandes', 'Dîmes', 'Contributions à l’Évangéliste', 'Sainte-Cène', 'Spécial')),
  origin TEXT NOT NULL DEFAULT 'Culte',
  amount BIGINT NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Espèces', 'Virement', 'Mobile Money')),
  destination TEXT NOT NULL CHECK (destination IN ('Trésorerie générale', 'Caisse locale', 'À préciser')),
  reference TEXT NOT NULL UNIQUE,
  notes TEXT,
  created_by TEXT NOT NULL REFERENCES app_users(firebase_uid),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assembly_id UUID NOT NULL REFERENCES assemblies(id),
  expense_date DATE NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('locale', 'nationale')),
  category TEXT NOT NULL,
  label TEXT,
  beneficiary TEXT NOT NULL,
  amount BIGINT NOT NULL CHECK (amount > 0),
  receipt_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'soumise' CHECK (status IN ('brouillon', 'soumise', 'validée', 'rejetée', 'payée', 'annulée')),
  created_by TEXT NOT NULL REFERENCES app_users(firebase_uid),
  validated_by TEXT REFERENCES app_users(firebase_uid),
  second_validated_by TEXT REFERENCES app_users(firebase_uid),
  paid_by TEXT REFERENCES app_users(firebase_uid),
  status_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (category <> 'Autre' OR NULLIF(trim(label), '') IS NOT NULL),
  CHECK (status <> 'payée' OR paid_by IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS monthly_closures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assembly_id UUID NOT NULL REFERENCES assemblies(id),
  month DATE NOT NULL,
  total_revenue BIGINT NOT NULL DEFAULT 0,
  total_expenses BIGINT NOT NULL DEFAULT 0,
  general_treasury_amount BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'préparée' CHECK (status IN ('préparée', 'validée_trésorière', 'validée_pasteur', 'transférée', 'reçue', 'verrouillée')),
  transfer_method TEXT CHECK (transfer_method IN ('Espèces', 'Virement', 'Mobile Money')),
  transfer_reference TEXT,
  created_by TEXT NOT NULL REFERENCES app_users(firebase_uid),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (assembly_id, month)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_uid TEXT NOT NULL REFERENCES app_users(firebase_uid),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_services_assembly_date ON worship_services (assembly_id, service_date DESC);
CREATE INDEX IF NOT EXISTS idx_entries_assembly_date ON treasury_entries (assembly_id, entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_assembly_date ON expenses (assembly_id, expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_closures_assembly_month ON monthly_closures (assembly_id, month DESC);
