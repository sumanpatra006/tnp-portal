export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <main className="p-8">
      <h1 className="text-2xl font-semibold">Shared drive</h1>
      <p>Placeholder for share link {token.slice(0, 6)}…</p>
    </main>
  );
}
