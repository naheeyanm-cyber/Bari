import { HouseLine, UserCircle } from "@phosphor-icons/react";
import { useState, type FormEvent } from "react";
import { SlipDocument } from "../components/Documents";
import { Button, ErrorNote, Field, Input, cx } from "../components/ui";
import { api } from "../lib/api";
import { addDays, firstOfMonth } from "../lib/format";
import { useSession } from "../lib/session";
import { demoAllowed, isConfigured } from "../lib/firebase";
import type { Payment, Role } from "../lib/types";

const sample: Payment = {
  id: "preview", lease_id: "", invoice_id: null, bill_no: "BIL-2611-00041", period: firstOfMonth(0),
  slip_no: "SLP-2611-00118", amount: 35580, method: "bkash", reference: "8KD27XQ1PL", paid_on: addDays(firstOfMonth(0), 4),
  note: null, created_at: "", tenant_name: "Nusrat Jahan", tenant_phone: null, unit_label: "4B",
  building_name: "Shapla Residency", building_address: "House 12, Road 7, Dhanmondi, Dhaka",
};

export function Login() {
  const { startDemo, reloadProfile } = useSession();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [role, setRole] = useState<Role>("tenant");
  const [form, setForm] = useState({ email: "", password: "", full_name: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null); setInfo(null); setBusy(true);
    try {
      if (mode === "in") {
        await api.signIn(form.email, form.password);
        await reloadProfile();
      } else {
        const r = await api.signUp({ ...form, role });
        if (r.needsConfirmation) setInfo("Check your email to confirm your account, then sign in.");
        else await reloadProfile();
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-[100dvh] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-[8px] bg-ink text-[15px] font-bold text-on-ink">B</span>
          <span className="text-[17px] font-semibold tracking-[-0.02em]">Bari</span>
        </div>

        <div className="enter my-auto w-full max-w-[400px] py-12">
          <h1 className="text-[34px] font-semibold leading-[1.1] tracking-[-0.03em] md:text-[40px]">Rent, bills and requests in one place.</h1>
          <p className="mt-3 text-[15px] text-muted">For homeowners and tenants. Every payment gets a slip, every problem gets a reply.</p>

          {isConfigured ? (
            <form onSubmit={submit} className="mt-10 flex flex-col gap-4">
              {mode === "up" ? (
                <>
                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="I am a">
                    {([["tenant", "I rent a flat", UserCircle], ["owner", "I own a building", HouseLine]] as const).map(([r, t, Icon]) => (
                      <button type="button" key={r} role="radio" aria-checked={role === r} onClick={() => setRole(r)}
                        className={cx("flex flex-col items-start gap-2 rounded-[8px] border p-3 text-left text-sm transition-colors",
                          role === r ? "border-ink bg-surface" : "border-line text-muted hover:border-line-strong")}>
                        <Icon size={20} weight={role === r ? "fill" : "regular"} /> {t}
                      </button>
                    ))}
                  </div>
                  <Field label="Full name">{(id) => <Input id={id} required value={form.full_name} onChange={set("full_name")} autoComplete="name" />}</Field>
                  <Field label="Mobile number" hint="Used by your owner or tenants to reach you">{(id) => <Input id={id} type="tel" value={form.phone} onChange={set("phone")} placeholder="01XXX-XXXXXX" autoComplete="tel" />}</Field>
                </>
              ) : null}
              <Field label="Email" hint={mode === "up" && role === "tenant" ? "Use the email your owner registered for you" : undefined}>
                {(id) => <Input id={id} type="email" required value={form.email} onChange={set("email")} autoComplete="email" />}
              </Field>
              <Field label="Password">{(id) => <Input id={id} type="password" required minLength={6} value={form.password} onChange={set("password")} autoComplete={mode === "in" ? "current-password" : "new-password"} />}</Field>
              {err ? <ErrorNote message={err} /> : null}
              {info ? <p className="rounded-[8px] bg-green-bg px-4 py-3 text-sm text-green-fg">{info}</p> : null}
              <Button variant="primary" type="submit" loading={busy} className="mt-2 h-11">{mode === "in" ? "Sign in" : "Create account"}</Button>
              <button type="button" onClick={() => { setMode(mode === "in" ? "up" : "in"); setErr(null); }} className="text-sm text-muted hover:text-ink">
                {mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
              </button>
            </form>
          ) : null}

          {demoAllowed ? (
            <div className={cx("flex flex-col gap-3", isConfigured ? "mt-10 border-t border-line pt-8" : "mt-10")}>
              <p className="text-sm text-muted">{isConfigured ? "Or look around with sample data:" : "Explore with sample data from a Dhanmondi building:"}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button variant={isConfigured ? "secondary" : "primary"} className="h-11" onClick={() => startDemo("owner")}><HouseLine size={18} /> As homeowner</Button>
                <Button className="h-11" onClick={() => startDemo("tenant")}><UserCircle size={18} /> As tenant</Button>
              </div>
            </div>
          ) : null}
        </div>

        <p className="text-xs text-muted">Amounts in Bangladeshi Taka. Works on web and Android.</p>
      </div>

      <div className="relative hidden items-center justify-center overflow-hidden border-l border-line bg-sunken p-12 lg:flex">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.7),transparent_55%)] dark:bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.03),transparent_55%)]" />
        <div className="enter relative w-full max-w-[420px]" aria-label="Example rent slip">
          <SlipDocument p={sample} compact />
          <p className="mt-4 text-center text-[13px] text-muted">Every payment produces a slip like this, ready to print or share.</p>
        </div>
      </div>
    </div>
  );
}
