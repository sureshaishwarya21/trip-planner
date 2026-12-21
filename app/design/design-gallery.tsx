"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

type Theme = {
  id: string;
  name: string;
  mood: string;
  type: string;
  why: string;
  vars: Record<string, string>;
};

// Each direction is a set of CSS variables. The screens below read only these variables,
// which is also how the real app would apply a theme: one place, every page.
const THEMES: Theme[] = [
  {
    id: "campfire",
    name: "Campfire",
    mood: "Cream paper, clay and honey. Feels like a handwritten invite.",
    type: "Fraunces (soft serif) for headings, Inter for text.",
    why: "The warmest of the three and the most personal. The clay red sits close to error red, so warnings need an icon as well as color.",
    vars: {
      "--bg": "#FBF6EF",
      "--surface": "#FFFFFF",
      "--surface-2": "#F4EBDF",
      "--text": "#2B1E16",
      "--muted": "#6E5B51",
      "--border": "#E6D8C7",
      "--primary": "#A94A24",
      "--on-primary": "#FFFFFF",
      "--accent": "#E3B04B",
      "--on-accent": "#2B1E16",
      "--good": "#2F6B3F",
      "--good-bg": "#E5F0E3",
      "--warn": "#8A5A0B",
      "--warn-bg": "#FBEBC8",
      "--me": "#A94A24",
      "--on-me": "#FFFFFF",
      "--them": "#F4EBDF",
      "--on-them": "#2B1E16",
      "--font-head": "var(--font-fraunces), Georgia, serif",
      "--font-body": "var(--font-inter), system-ui, sans-serif",
      "--head-weight": "600",
      "--radius-card": "22px",
      "--radius-btn": "14px",
      "--radius-bubble": "20px",
      "--shadow": "0 1px 2px rgba(43,30,22,.06), 0 4px 14px rgba(43,30,22,.05)",
    },
  },
  {
    id: "trailhead",
    name: "Trailhead",
    mood: "Pine green on warm sand, with a sunset orange accent. Calm and outdoorsy.",
    type: "DM Sans throughout, bold headings, pill buttons.",
    why: "Green reads as confirmed and safe, which suits a product that holds money and private details. It stays distinct from amber warnings and red errors, and from iMessage blue.",
    vars: {
      "--bg": "#F6F3EC",
      "--surface": "#FFFFFF",
      "--surface-2": "#EBEFE6",
      "--text": "#16231C",
      "--muted": "#52615A",
      "--border": "#DAE0D3",
      "--primary": "#1E5B43",
      "--on-primary": "#FFFFFF",
      "--accent": "#D9853A",
      "--on-accent": "#16231C",
      "--good": "#1E5B43",
      "--good-bg": "#DDEDE3",
      "--warn": "#8A4B0F",
      "--warn-bg": "#FBE6CF",
      "--me": "#1E5B43",
      "--on-me": "#FFFFFF",
      "--them": "#EBEFE6",
      "--on-them": "#16231C",
      "--font-head": "var(--font-dmsans), system-ui, sans-serif",
      "--font-body": "var(--font-dmsans), system-ui, sans-serif",
      "--head-weight": "700",
      "--radius-card": "20px",
      "--radius-btn": "999px",
      "--radius-bubble": "20px",
      "--shadow": "0 1px 2px rgba(22,35,28,.06), 0 6px 16px rgba(22,35,28,.05)",
    },
  },
  {
    id: "trailhead-dark",
    name: "Trailhead dark",
    mood: "The recommended direction in dark mode.",
    type: "DM Sans throughout, bold headings, pill buttons.",
    why: "Same structure; the green lightens so text on it and around it keeps at least 4.5:1 contrast.",
    vars: {
      "--bg": "#0E1612",
      "--surface": "#16211B",
      "--surface-2": "#1F2C25",
      "--text": "#E7EEE9",
      "--muted": "#A1B3A8",
      "--border": "#2B3A32",
      "--primary": "#86CFA6",
      "--on-primary": "#0E1612",
      "--accent": "#EBA862",
      "--on-accent": "#0E1612",
      "--good": "#86CFA6",
      "--good-bg": "#1C3428",
      "--warn": "#F2BE7E",
      "--warn-bg": "#3A2A17",
      "--me": "#2F7A5A",
      "--on-me": "#FFFFFF",
      "--them": "#1F2C25",
      "--on-them": "#E7EEE9",
      "--font-head": "var(--font-dmsans), system-ui, sans-serif",
      "--font-body": "var(--font-dmsans), system-ui, sans-serif",
      "--head-weight": "700",
      "--radius-card": "20px",
      "--radius-btn": "999px",
      "--radius-bubble": "20px",
      "--shadow": "0 0 0 1px rgba(255,255,255,.02)",
    },
  },
  {
    id: "postcard",
    name: "Postcard",
    mood: "Ink navy with a marigold stamp. Crisp, a little playful, travel-poster energy.",
    type: "Bricolage Grotesque for headings, Inter for text, tighter corners.",
    why: "The most distinctive and the most 'travel'. Navy reads as trustworthy, but it sits close to iMessage blue and to link blue, so it needs care.",
    vars: {
      "--bg": "#F6F7FB",
      "--surface": "#FFFFFF",
      "--surface-2": "#ECEFF9",
      "--text": "#121935",
      "--muted": "#505977",
      "--border": "#DCE1F0",
      "--primary": "#27357F",
      "--on-primary": "#FFFFFF",
      "--accent": "#F2B53A",
      "--on-accent": "#121935",
      "--good": "#1D6B4F",
      "--good-bg": "#DFF1E8",
      "--warn": "#8A5A00",
      "--warn-bg": "#FCEFCB",
      "--me": "#27357F",
      "--on-me": "#FFFFFF",
      "--them": "#ECEFF9",
      "--on-them": "#121935",
      "--font-head": "var(--font-bricolage), system-ui, sans-serif",
      "--font-body": "var(--font-inter), system-ui, sans-serif",
      "--head-weight": "700",
      "--radius-card": "12px",
      "--radius-btn": "10px",
      "--radius-bubble": "16px",
      "--shadow": "0 1px 0 rgba(18,25,53,.04), 0 2px 8px rgba(18,25,53,.06)",
    },
  },
];

const RECOMMENDED = "trailhead";

export function DesignGallery({ appName }: { appName: string }) {
  const [active, setActive] = useState(RECOMMENDED);

  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.slice(1);
      if (THEMES.some((t) => t.id === id)) setActive(id);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  const theme = THEMES.find((t) => t.id === active)!;

  return (
    <main className="mx-auto w-full max-w-[1720px] px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold">Design directions</h1>
      <p className="mt-1 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
        Three theme directions for {appName}, each shown on four screens at phone width. Sample data only; nothing here is
        saved. Preview only, never in production.
      </p>

      <LogoPanel />

      <nav aria-label="Directions" className="sticky top-0 z-10 -mx-4 mt-4 flex gap-2 overflow-x-auto bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        {THEMES.map((t) => (
          <a
            key={t.id}
            href={`#${t.id}`}
            aria-current={t.id === active ? "true" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium ${
              t.id === active
                ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900"
                : "border-zinc-300 text-zinc-800 dark:border-zinc-700 dark:text-zinc-200"
            }`}
          >
            <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: t.vars["--primary"] }} />
            {t.name}
            {t.id === RECOMMENDED && <span className="text-xs opacity-70">recommended</span>}
          </a>
        ))}
      </nav>

      <section aria-label={`${theme.name} notes`} className="mt-2 grid gap-4 rounded-2xl border border-zinc-200 p-4 sm:grid-cols-[1fr_auto] dark:border-zinc-800">
        <div>
          <h2 className="text-lg font-semibold">
            {theme.name}
            {theme.id === RECOMMENDED && <span className="ml-2 text-sm font-normal text-zinc-500">recommended</span>}
          </h2>
          <p className="mt-1 text-sm">{theme.mood}</p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Type: {theme.type}</p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{theme.why}</p>
        </div>
        <ul className="flex flex-wrap items-start gap-2" aria-label="Palette">
          {["--bg", "--surface-2", "--primary", "--accent", "--text", "--muted"].map((k) => (
            <li key={k} className="flex flex-col items-center gap-1 text-[11px] text-zinc-600 dark:text-zinc-400">
              <span className="h-10 w-10 rounded-lg border border-black/10" style={{ background: theme.vars[k] }} />
              {theme.vars[k]}
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-6 grid justify-center gap-6 [grid-template-columns:repeat(auto-fit,minmax(300px,390px))]">
        <Frame theme={theme} label="Home" id="home">
          <HomeScreen appName={appName} />
        </Frame>
        <Frame theme={theme} label="Chat" id="chat">
          <ChatScreen appName={appName} />
        </Frame>
        <Frame theme={theme} label="Friend setup confirm" id="setup">
          <SetupScreen appName={appName} />
        </Frame>
        <Frame theme={theme} label="Organizer dashboard" id="dashboard">
          <DashboardScreen appName={appName} />
        </Frame>
      </div>
    </main>
  );
}

function Frame({ theme, label, id, children }: { theme: Theme; label: string; id: string; children: ReactNode }) {
  return (
    <figure className="m-0">
      <figcaption className="mb-2 text-sm font-medium text-zinc-600 dark:text-zinc-400">{label}</figcaption>
      <div
        data-screen={id}
        className="overflow-hidden rounded-[28px] border border-black/10 bg-[var(--bg)] text-[var(--text)] [font-family:var(--font-body)]"
        style={theme.vars as CSSProperties}
      >
        {children}
      </div>
    </figure>
  );
}

/* ---------- shared pieces, all driven by the theme variables ---------- */

function AppBar({ appName, initials = "MR" }: { appName: string; initials?: string }) {
  return (
    <div className="flex items-center justify-between px-5 pt-5 pb-2">
      <span className="text-lg [font-family:var(--font-head)] [font-weight:var(--head-weight)]">{appName}</span>
      <span
        aria-label="Your account"
        className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-semibold text-[var(--on-accent)]"
      >
        {initials}
      </span>
    </div>
  );
}

function H1({ children }: { children: ReactNode }) {
  return <h3 className="text-[26px] leading-tight [font-family:var(--font-head)] [font-weight:var(--head-weight)]">{children}</h3>;
}

function H2({ children }: { children: ReactNode }) {
  return <h4 className="text-base [font-family:var(--font-head)] [font-weight:var(--head-weight)]">{children}</h4>;
}

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 [box-shadow:var(--shadow)] ${className}`}
    >
      {children}
    </div>
  );
}

function Button({ children, kind = "primary", className = "" }: { children: ReactNode; kind?: "primary" | "secondary"; className?: string }) {
  const look =
    kind === "primary"
      ? "bg-[var(--primary)] text-[var(--on-primary)]"
      : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]";
  return (
    <span
      role="button"
      className={`inline-flex min-h-12 items-center justify-center rounded-[var(--radius-btn)] px-5 text-[15px] font-semibold ${look} ${className}`}
    >
      {children}
    </span>
  );
}

function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "warn" }) {
  const look =
    tone === "good"
      ? "bg-[var(--good-bg)] text-[var(--good)]"
      : tone === "warn"
        ? "bg-[var(--warn-bg)] text-[var(--warn)]"
        : "bg-[var(--surface-2)] text-[var(--muted)]";
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${look}`}>{children}</span>;
}

function Muted({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`text-sm text-[var(--muted)] ${className}`}>{children}</p>;
}

function Progress({ value }: { value: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${value}%` }} />
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="text-xs text-[var(--muted)]">{hint}</span>}
    </div>
  );
}

function Input({ value, placeholder }: { value?: string; placeholder?: string }) {
  return (
    <span className="flex min-h-12 items-center rounded-[calc(var(--radius-btn)*0+12px)] border border-[var(--border)] bg-[var(--surface)] px-4 text-[15px]">
      {value ?? <span className="text-[var(--muted)]">{placeholder}</span>}
    </span>
  );
}

/* ---------- screens ---------- */

function HomeScreen({ appName }: { appName: string }) {
  return (
    <div className="pb-6">
      <AppBar appName={appName} />
      <div className="flex flex-col gap-4 px-5 pt-3">
        <div>
          <H1>Hi Maya</H1>
          <Muted className="mt-1">Here&apos;s where your trips stand.</Muted>
        </div>

        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <H2>Cabin crew</H2>
              <Muted>Tahoe cabin · Jan 29 to 31</Muted>
            </div>
            <Pill tone="good">Organizer</Pill>
          </div>
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="font-semibold">18 of 24 set up</span>
            <span className="text-[var(--muted)]">6 to go</span>
          </div>
          <div className="mt-2">
            <Progress value={75} />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button>Dashboard</Button>
            <Button kind="secondary">Chat</Button>
          </div>
        </Card>

        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <H2>Roommates reunion</H2>
              <Muted>No trip yet</Muted>
            </div>
            <Pill>Member</Pill>
          </div>
          <Muted className="mt-3">When someone starts a trip, it shows up here.</Muted>
        </Card>

        <Card className="bg-[var(--surface-2)] [box-shadow:none]">
          <H2>Planning something new?</H2>
          <Muted className="mt-1">Tell {appName} where and when, and it will set up the trip and invite your friends.</Muted>
          <Button className="mt-3 w-full">Start a trip in chat</Button>
        </Card>
      </div>
    </div>
  );
}

function Bubble({ from, children }: { from: "me" | "them"; children: ReactNode }) {
  const me = from === "me";
  return (
    <div className={`flex ${me ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[82%] rounded-[var(--radius-bubble)] px-4 py-2.5 text-[15px] leading-snug ${
          me ? "rounded-br-md bg-[var(--me)] text-[var(--on-me)]" : "rounded-bl-md bg-[var(--them)] text-[var(--on-them)]"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function ChatScreen({ appName }: { appName: string }) {
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-3 border-b border-[var(--border)] px-5 pt-5 pb-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--primary)] text-sm font-bold text-[var(--on-primary)]">
          {appName.slice(0, 1)}
        </span>
        <div>
          <p className="text-[15px] [font-family:var(--font-head)] [font-weight:var(--head-weight)]">{appName}</p>
          <p className="text-xs text-[var(--muted)]">Cabin crew · private chat</p>
        </div>
      </div>
      <div className="flex flex-col gap-2 px-4 py-4">
        <Bubble from="them">Hi Maya! Where are you headed, and when?</Bubble>
        <Bubble from="me">Tahoe cabin, Jan 29 to 31. About $300 each.</Bubble>
        <Bubble from="them">Got it. Who&apos;s coming? Send names and numbers, or share their contacts.</Bubble>
        <Bubble from="me">Priya 415 555 0134, Dev 650 555 0188</Bubble>
        <Bubble from="them">
          Here&apos;s the list:
          <br />
          1. Priya, (415) 555-0134
          <br />
          2. Dev, (650) 555-0188
          <br />
          Reply YES to save it.
        </Bubble>
        <Bubble from="me">YES</Bubble>
        <div className="flex justify-start">
          <div className="max-w-[88%] rounded-[var(--radius-bubble)] rounded-bl-md bg-[var(--them)] p-3 text-[15px] text-[var(--on-them)]">
            Saved. Paste this into your group chat:
            <div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-[var(--text)]">
              Hey all, I&apos;m using {appName} to plan the cabin. Private details go on your secure setup page, never in texts. Tap to set up: …vercel.app/j/7Kq
            </div>
            <Button className="mt-2 w-full min-h-11">Copy intro</Button>
          </div>
        </div>
      </div>
      <div className="flex items-end gap-2 border-t border-[var(--border)] px-4 py-3">
        <span className="flex min-h-11 flex-1 items-center rounded-[22px] border border-[var(--border)] bg-[var(--surface)] px-4 text-[15px] text-[var(--muted)]">
          Message
        </span>
        <Button className="min-h-11 px-4">Send</Button>
      </div>
    </div>
  );
}

function Segmented({ options, selected }: { options: string[]; selected: string }) {
  return (
    <div className="grid grid-cols-4 gap-1 rounded-[calc(var(--radius-btn)*0+14px)] bg-[var(--surface-2)] p-1" role="radiogroup">
      {options.map((o) => (
        <span
          key={o}
          role="radio"
          aria-checked={o === selected}
          className={`flex min-h-11 items-center justify-center rounded-[10px] text-sm font-semibold ${
            o === selected ? "bg-[var(--surface)] text-[var(--text)] [box-shadow:var(--shadow)]" : "text-[var(--muted)]"
          }`}
        >
          {o}
        </span>
      ))}
    </div>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] pr-2 pl-3.5 text-sm font-semibold">
      {children}
      <span aria-label="Remove" className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--surface-2)] text-xs text-[var(--muted)]">
        ✕
      </span>
    </span>
  );
}

function SetupScreen({ appName }: { appName: string }) {
  return (
    <div className="pb-6">
      <AppBar appName={appName} initials="PS" />
      <div className="flex flex-col gap-5 px-5 pt-3">
        <div>
          <Pill tone="good">Cabin crew · Jan 29 to 31</Pill>
          <div className="mt-3">
            <H1>Check your details</H1>
          </div>
          <Muted className="mt-1">We filled these in from your chat. Fix anything that&apos;s off, then confirm.</Muted>
        </div>

        <Field label="Name">
          <Input value="Priya Shah" />
        </Field>
        <Field label="Home airports">
          <div className="flex flex-wrap gap-2">
            <Chip>SFO</Chip>
            <Chip>OAK</Chip>
            <span className="inline-flex min-h-10 items-center rounded-full border border-dashed border-[var(--border)] px-3.5 text-sm font-semibold text-[var(--primary)]">
              + Add
            </span>
          </div>
        </Field>
        <Field label="Food">
          <Input value="Vegetarian" />
        </Field>
        <Field label="On the mountain">
          <Segmented options={["Ski", "Board", "Both", "Neither"]} selected="Board" />
        </Field>

        <Card className="bg-[var(--surface-2)] [box-shadow:none]">
          <div className="flex items-center gap-2">
            <span aria-hidden>🔒</span>
            <H2>Private to you</H2>
          </div>
          <Muted className="mt-1">Only you and the organizer see these. They&apos;re never sent in a text or shown to the group.</Muted>
          <div className="mt-4 flex flex-col gap-4">
            <Field label="Budget comfort">
              <div className="flex flex-col gap-2">
                {["Keep it cheap", "Middle of the road", "Happy to splurge"].map((o, i) => (
                  <span
                    key={o}
                    role="radio"
                    aria-checked={i === 1}
                    className={`flex min-h-12 items-center gap-3 rounded-xl border px-4 text-[15px] ${
                      i === 1 ? "border-[var(--primary)] bg-[var(--surface)] font-semibold" : "border-[var(--border)] bg-[var(--surface)]"
                    }`}
                  >
                    <span
                      className={`h-5 w-5 rounded-full border-2 ${i === 1 ? "border-[var(--primary)] [box-shadow:inset_0_0_0_3px_var(--surface)] bg-[var(--primary)]" : "border-[var(--border)]"}`}
                    />
                    {o}
                  </span>
                ))}
              </div>
            </Field>
            <Field label="Citizenship" hint="Only used to flag trips that may need a visa.">
              <Input value="United States" />
            </Field>
          </div>
        </Card>

        <Button className="w-full">Looks good, confirm</Button>
        <Muted className="-mt-2 text-center">You can change these anytime in your profile.</Muted>
      </div>
    </div>
  );
}

function PersonRow({ name, status, tone }: { name: string; status: string; tone: "good" | "warn" | "neutral" }) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .join("");
  return (
    <li className="flex min-h-14 items-center gap-3 border-t border-[var(--border)] first:border-t-0">
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-2)] text-xs font-semibold">{initials}</span>
      <span className="flex-1 text-[15px] font-medium">{name}</span>
      <Pill tone={tone}>{status}</Pill>
    </li>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-2xl bg-[var(--surface-2)] p-3">
      <p className="text-2xl [font-family:var(--font-head)] [font-weight:var(--head-weight)]">{value}</p>
      <p className="text-xs font-medium text-[var(--muted)]">{label}</p>
    </div>
  );
}

function DashboardScreen({ appName }: { appName: string }) {
  return (
    <div className="pb-6">
      <AppBar appName={appName} />
      <div className="flex flex-col gap-4 px-5 pt-3">
        <div>
          <H1>Cabin crew</H1>
          <Muted className="mt-1">Tahoe cabin · Jan 29 to 31 · only you see this page</Muted>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Stat value="18/24" label="Set up" />
          <Stat value="16" label="Going" />
          <Stat value="2/3" label="Booked" />
        </div>

        <Card>
          <div className="flex items-center justify-between">
            <H2>People</H2>
            <span className="text-sm font-semibold text-[var(--primary)]">Nudge 6</span>
          </div>
          <ul className="mt-2">
            <PersonRow name="Priya Shah" status="Going" tone="good" />
            <PersonRow name="Dev Patel" status="Set up" tone="good" />
            <PersonRow name="Jordan Lee" status="Maybe" tone="warn" />
            <PersonRow name="Sam Ortiz" status="Invited" tone="neutral" />
          </ul>
        </Card>

        <Card>
          <H2>Bookings</H2>
          <ul className="mt-2 flex flex-col gap-3">
            <li className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[15px] font-medium">Tahoe cabin</p>
                <Muted>4 bedrooms · Jan 29 to 31</Muted>
              </div>
              <span className="text-[15px] font-semibold">$1,840</span>
            </li>
            <li className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[15px] font-medium">Rental SUV</p>
                <Muted>Pick up SFO, Jan 29</Muted>
              </div>
              <span className="text-[15px] font-semibold">$412</span>
            </li>
            <li className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[15px] font-medium">Lift tickets</p>
                <Muted>Not booked yet</Muted>
              </div>
              <Pill tone="warn">To do</Pill>
            </li>
          </ul>
          <Button kind="secondary" className="mt-4 w-full">
            Add a booking
          </Button>
        </Card>
      </div>
    </div>
  );
}

/* ---------- logo (PM's shapes, recolored into Trailhead) ---------- */

function LogoPanel() {
  const options = [
    { id: "orange", label: "Option A: orange swoosh (default)" },
    { id: "pine", label: "Option B: light pine swoosh" },
  ];
  return (
    <section aria-labelledby="logo-heading" data-section="logo" className="mt-6 flex flex-col gap-4">
      <h2 id="logo-heading" className="text-lg font-semibold">
        Logo
      </h2>
      <p className="max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
        Your logo&apos;s shapes, traced to SVG and recolored: pine green for the mark and wordmark, with the swoosh in either
        orange or a lighter pine. Each has a light version for dark mode. The small mark is for the tab icon and anything under
        about 40px tall.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {options.map((o) => (
          <figure key={o.id} data-logo={o.id} className="m-0 overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800">
            <figcaption className="px-4 pt-3 text-sm font-medium">{o.label}</figcaption>
            <div className="mt-3 flex items-center justify-center bg-[#F6F3EC] px-6 py-8">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/brand/logo-${o.id}.svg`} alt={`Logo, ${o.label}, on sand`} className="h-16 w-auto sm:h-20" />
            </div>
            <div className="flex items-center justify-center bg-[#FCF9EF] px-6 py-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/brand/logo-${o.id}-cream.svg`} alt={`Logo, ${o.label}, on cream`} className="h-12 w-auto" />
            </div>
            <div className="flex items-center justify-center bg-[#0E1612] px-6 py-8">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/brand/logo-${o.id}-dark.svg`} alt={`Logo, ${o.label}, dark mode`} className="h-16 w-auto sm:h-20" />
            </div>
            <div className="flex items-center gap-3 border-t border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/brand/logo-${o.id}.svg`} alt="" className="h-9 w-auto dark:hidden" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/brand/logo-${o.id}-dark.svg`} alt="" className="hidden h-9 w-auto dark:block" />
              <span className="text-xs text-zinc-500">in a page header, 36px tall</span>
            </div>
          </figure>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-4 rounded-2xl border border-zinc-200 bg-[#F6F3EC] p-4 dark:border-zinc-800">
        {[96, 48, 32, 16].map((px) => (
          <div key={px} className="flex flex-col items-center gap-1 text-[11px] text-zinc-600">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/mark-tile.svg" alt={`Mark, ${px}px`} style={{ width: px, height: px }} />
            {px}px
          </div>
        ))}
        <div className="flex flex-col items-center gap-1 text-[11px] text-zinc-600">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#0E1612]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/mark-dark.svg" alt="Mark, dark mode" className="h-9 w-9" />
          </span>
          dark
        </div>
      </div>
    </section>
  );
}
