interface TestimonialItem {
  id: string;
  name: string;
  role: string;
  quote: string;
  initials: string;
  desktopOnly?: boolean;
}

const TESTIMONIALS: TestimonialItem[] = [
  {
    id: 'elena',
    name: 'Elena Rostova',
    role: 'VP Legal Ops · Acme Global',
    quote:
      '"Every clause answer links directly to the exact contract page. Our audit prep time dropped by 70%."',
    initials: 'ER',
  },
  {
    id: 'marcus',
    name: 'Marcus Johnson',
    role: 'Head of FP&A · Northstar',
    quote:
      '"Zero hallucinations across our Q4 EBITDA models. It cites the exact sheet and row every time."',
    initials: 'MJ',
    desktopOnly: true,
  },
];

/**
 * Editorial split-screen visual column with floating customer testimonials.
 */
export function AuthHeroPanel() {
  return (
    <aside aria-label="Customer Testimonials" className="hidden md:block flex-1 relative p-20">
      <div
        className="relative w-full h-full min-h-[calc(100vh-40px)] rounded-lg overflow-hidden border border-outline bg-surface-subtle"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 20%, #FFF1F2 0%, #EBEBEB 45%, #D4D4D8 100%)',
        }}
      >
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(34,34,34,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,34,34,0.08) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-pitch/65 via-pitch/15 to-transparent" />

        <div className="absolute bottom-32 left-20 right-20 grid grid-cols-1 xl:grid-cols-2 gap-15">
          {TESTIMONIALS.map((item) => (
            <div
              key={item.id}
              className={
                item.desktopOnly
                  ? 'hidden xl:flex rounded-card bg-surface/95 backdrop-blur-md border border-outline p-20 items-start gap-15 shadow-sm'
                  : 'rounded-card bg-surface/95 backdrop-blur-md border border-outline p-20 flex items-start gap-15 shadow-sm'
              }
            >
              <span className="w-10 h-10 rounded-md bg-secondary text-on-secondary flex items-center justify-center font-t03 text-t03 shrink-0">
                {item.initials}
              </span>
              <div className="flex flex-col gap-1 min-w-0">
                <div className="font-t04 text-t04-medium text-on-surface">{item.name}</div>
                <div className="font-mono text-mono-sm text-on-surface-variant">{item.role}</div>
                <p className="font-t05 text-t05 text-on-surface mt-1 text-pretty">
                  {item.quote}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
