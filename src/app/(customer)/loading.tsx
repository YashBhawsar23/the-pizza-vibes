export default function CustomerLoading() {
  return (
    <div className="min-h-screen bg-[#fffbf5] flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-4 animate-pulse">
        <div className="h-12 rounded-2xl bg-[#f5efe6]" />
        <div className="h-28 rounded-3xl bg-[#f5efe6]" />
        <div className="h-44 rounded-3xl bg-[#f5efe6]" />
      </div>
    </div>
  );
}
