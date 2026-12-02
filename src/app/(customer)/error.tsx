"use client";

export default function CustomerError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#fffbf5] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-3xl border border-[#e8ded1] p-7 text-center space-y-4 shadow-sm">
        <h1 className="text-xl font-bold text-[#1c1917]">
          Something went wrong
        </h1>
        <p className="text-sm text-[#6b5e54]">
          We had trouble loading this page. Please tap below to try again or ask
          our café staff for help.
        </p>
        <button
          type="button"
          onClick={reset}
          className="px-5 py-2.5 rounded-xl bg-[#d9431a] hover:bg-[#b83612] text-white text-xs font-bold transition"
        >
          Try Again
        </button>
      </div>
    </div>
  );
}
