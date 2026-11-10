export default function HomePage() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-5xl items-center px-5 py-12 sm:px-10">
      <section className="rounded-xl border bg-card px-6 py-12 text-card-foreground sm:px-12 sm:py-16">
        <p className="mb-6 inline-block rounded-full bg-secondary px-3 py-1 text-sm font-semibold text-secondary-foreground">
          Project foundation
        </p>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-6xl">
          Universal Budgeting
        </h1>
        <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-xl">
          A budgeting app for personal finances, independent projects, and shared spaces.
        </p>
      </section>
    </main>
  );
}
