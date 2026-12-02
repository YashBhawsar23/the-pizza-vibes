export default function AdminLoading() {
  return (
    <div className="space-y-4">
      <div className="h-9 w-60 rounded-xl bg-[#e8ded1]/45" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 rounded-2xl bg-white/75 border border-[#e8ded1]"
          />
        ))}
      </div>
      <div className="h-64 rounded-2xl bg-white/75 border border-[#e8ded1]" />
    </div>
  );
}
