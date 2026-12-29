export function MatchOver() {
  return <main className="min-h-screen bg-sun p-4 md:p-12">
    <div className="card grid max-w-[34rem] gap-4" role="alert">
      <h1 className="m-0 text-2xl font-black">These match rounds are over.</h1>
      <a className="button justify-self-start" href="/?practice">Try the made-up rounds</a>
    </div>
  </main>
}
