"use client";

export default function AdminError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="bg-white rounded-3xl border border-[#e8ded1] p-8 max-w-lg mx-auto my-10 text-center space-y-4 shadow-sm">
      <h2 className="text-lg font-bold text-[#1c1917]">
        Unable to load admin view
      </h2>
      <p className="text-xs text-[#6b5e54]">
        A temporary server or database connection issue occurred.
      </p>
      <button
        type="button"
        onClick={reset}
        className="px-4 py-2 rounded-xl bg-[#d9431a] hover:bg-[#b83612] text-white text-xs font-bold"
      >
        Reload View
      </button>
    </div>
  );
}
