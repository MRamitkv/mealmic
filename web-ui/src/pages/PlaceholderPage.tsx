export default function PlaceholderPage({ title, slice }: { title: string; slice: string }) {
  return (
    <>
      <h1>{title}</h1>
      <p className="muted">Coming in slice {slice}.</p>
    </>
  );
}
