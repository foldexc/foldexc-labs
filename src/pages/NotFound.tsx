import { Link } from 'react-router-dom';
import { House, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center justify-center px-4 py-24 text-center">
      <span
        className="font-mono text-7xl font-bold tracking-tight text-gray-200 dark:text-gray-800"
        aria-hidden="true"
      >
        404
      </span>
      <h1 className="mt-4 font-display text-[28px] font-semibold leading-tight text-gray-950 dark:text-gray-50">
        Page not found
      </h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-gray-600 dark:text-gray-400">
        This route does not exist in FOLDEXC. Head back home to keep exploring.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <Link to="/" className="btn-primary">
          <House className="h-4 w-4" aria-hidden="true" />
          Back to the trading station
        </Link>
        <Link to="/markets" className="btn-ghost">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          View the markets
        </Link>
      </div>
    </div>
  );
}
