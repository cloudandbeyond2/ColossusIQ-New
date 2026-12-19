"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Card, CardBody, Field, inputClass } from "@/components/ui/primitives";

interface Summary {
  state: string;
  usable: boolean;
  readOnly: boolean;
  daysLeft: number | null;
  message: string;
  college: string | null;
  licenseId: string | null;
  expires: string | null;
  maxStudents: number | null;
  maxStaff: number | null;
}

const tone = (s: Summary) => (s.state === "valid" ? "teal" : s.state === "expiring" || s.state === "grace" ? "amber" : "rose");

export function ActivateForm({ initial, requestCode, enforced }: { initial: Summary; requestCode: string; enforced: boolean }) {
  const router = useRouter();
  const [status, setStatus] = useState<Summary>(initial);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(requestCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* the code is selectable text */
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/license/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: key.trim() }) });
      const data = (await res.json()) as Summary & { ok?: boolean; message?: string };
      if (res.ok && data.ok) {
        setStatus(data);
        setKey("");
        setTimeout(() => router.push("/login"), 1200);
      } else setError(data.message ?? "Activation failed.");
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-8 space-y-4">
      <Card>
        <CardBody className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-ink">Licence status</p>
            <Badge tone={tone(status)}>{status.state}</Badge>
          </div>
          <p className="text-sm text-ink-2">{status.message}</p>
          {status.college ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 pt-2 text-xs text-ink-3">
              <dt>Licensed to</dt>
              <dd className="text-ink">{status.college}</dd>
              <dt>Licence ID</dt>
              <dd className="font-mono text-ink">{status.licenseId}</dd>
              <dt>Valid until</dt>
              <dd className="text-ink">{status.expires}</dd>
              <dt>Students / staff</dt>
              <dd className="text-ink">
                {status.maxStudents} / {status.maxStaff}
              </dd>
            </dl>
          ) : null}
          {!enforced ? <p className="pt-1 text-xs text-ink-3">Licence enforcement is off in this build (development).</p> : null}
        </CardBody>
      </Card>

      <Card>
        <CardBody className="space-y-3">
          <Field label="1. Request code for this server" htmlFor="req" hint="Send this to your provider. It identifies this machine and contains no personal data.">
            <textarea id="req" readOnly rows={3} value={requestCode} className={`${inputClass} font-mono text-xs`} onFocus={(e) => e.currentTarget.select()} />
          </Field>
          <Button variant="secondary" size="sm" onClick={copy}>
            {copied ? "Copied" : "Copy request code"}
          </Button>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <form onSubmit={submit} className="space-y-3">
            <Field label="2. Activation key" htmlFor="key" error={error || undefined} hint="Starts with CIQ1. Paste it exactly as received.">
              <textarea id="key" rows={5} value={key} onChange={(e) => setKey(e.target.value)} placeholder="CIQ1.…" spellCheck={false} autoComplete="off" aria-invalid={!!error} className={`${inputClass} font-mono text-xs`} />
            </Field>
            <Button type="submit" disabled={busy || key.trim().length < 20}>
              {busy ? "Checking…" : "Activate"}
            </Button>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
