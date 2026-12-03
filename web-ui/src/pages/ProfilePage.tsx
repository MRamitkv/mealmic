import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ApiError, appApi, errorMessage } from "../api";
import FormError from "../components/FormError";
import TargetsCard from "../components/TargetsCard";
import { ACTIVITY_OPTIONS, EMPTY_FORM, GOAL_OPTIONS, formFromProfile, parseProfileForm, type ProfileForm } from "../profile";
import type { ProfileResponse } from "../types";

type LoadState = "loading" | "ready" | "error";

export default function ProfilePage() {
  const [load, setLoad] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<ProfileForm>(EMPTY_FORM);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    appApi<ProfileResponse>("/api/profile", { signal: controller.signal })
      .then((p) => {
        setProfile(p);
        setForm(formFromProfile(p));
        setLoad("ready");
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        if (e instanceof ApiError && e.code === "PROFILE_NOT_FOUND") {
          setLoad("ready"); // new user: empty form
          return;
        }
        setLoadError(errorMessage(e));
        setLoad("error");
      });
    return () => controller.abort();
  }, []);

  function update<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = parseProfileForm(form);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const p = await appApi<ProfileResponse>("/api/profile", { method: "PUT", body: parsed.value });
      setProfile(p);
      setForm(formFromProfile(p));
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (load === "loading") return <p className="muted">Loading your profile...</p>;
  if (load === "error") return <p className="error">Could not load your profile: {loadError}</p>;

  return (
    <>
      <h1>Profile</h1>
      {!profile && <p className="muted">Tell us a little about you so MealMic can set your daily targets.</p>}
      <form onSubmit={onSubmit} className="card" noValidate>
        <div className="row">
          <label>
            First name
            <input autoComplete="given-name" maxLength={50} value={form.first_name} onChange={(e) => update("first_name", e.target.value)} />
          </label>
          <label>
            <span>
              Middle name <span className="optional">(optional)</span>
            </span>
            <input autoComplete="additional-name" maxLength={50} value={form.middle_name} onChange={(e) => update("middle_name", e.target.value)} />
          </label>
          <label>
            Last name
            <input autoComplete="family-name" maxLength={50} value={form.last_name} onChange={(e) => update("last_name", e.target.value)} />
          </label>
        </div>
        <div className="row">
          <label>
            Age
            <input inputMode="numeric" value={form.age} onChange={(e) => update("age", e.target.value)} />
          </label>
          <label>
            Sex
            <select value={form.sex} onChange={(e) => update("sex", e.target.value as ProfileForm["sex"])}>
              <option value="">Choose...</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </label>
        </div>
        <div className="row">
          <label>
            Height (ft)
            <input inputMode="numeric" value={form.height_ft} onChange={(e) => update("height_ft", e.target.value)} />
          </label>
          <label>
            Height (in)
            <input inputMode="decimal" value={form.height_in} onChange={(e) => update("height_in", e.target.value)} />
          </label>
          <label>
            Weight (lb)
            <input inputMode="decimal" value={form.weight_lb} onChange={(e) => update("weight_lb", e.target.value)} />
          </label>
        </div>
        <label>
          Activity level
          <select
            value={form.activity_level}
            onChange={(e) => update("activity_level", e.target.value as ProfileForm["activity_level"])}
          >
            <option value="">Choose...</option>
            {ACTIVITY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Goal
          <select value={form.goal} onChange={(e) => update("goal", e.target.value as ProfileForm["goal"])}>
            <option value="">Choose...</option>
            {GOAL_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <FormError message={error} />
        <div className="actions">
          <button type="submit" disabled={busy}>
            {busy ? "Saving..." : "Save profile"}
          </button>
          {saved && (
            <span className="success" role="status">
              Saved.
            </span>
          )}
        </div>
      </form>
      {profile && (
        <>
          <TargetsCard targets={profile.targets} />
          <p>
            <Link to="/log">Log a meal</Link> or <Link to="/today">see today</Link>.
          </p>
        </>
      )}
    </>
  );
}
