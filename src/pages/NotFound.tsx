import { Link } from 'react-router-dom';
import { House, ArrowLeft } from 'lucide-react';
import { getMarketingUrl } from '../utils/domains';

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center justify-center px-4 py-24 text-center text-[#161513] dark:text-[#F2EFE9]">
      <span
        className="font-mono text-7xl font-bold tracking-tight text-[#DCD6C8] dark:text-[#2A2926]"
        aria-hidden="true"
      >
        404
      </span>
      <h1 className="font-editorial mt-4 text-[30px] font-semibold leading-tight text-[#161513] dark:text-[#F2EFE9]">
        Page not found
      </h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-[#4A4741] dark:text-[#B6B0A4]">
        This route does not exist in FOLDEXC. Head back home or open Markets to keep exploring.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <a
          href={getMarketingUrl()}
          className="inline-flex items-center gap-2 rounded-full border border-[#C8C0B0] bg-[#EAE4D7] px-4 py-2 text-[13px] font-semibold text-[#161513] transition-colors hover:bg-[#E1D9C8] dark:border-[#F3EFE6] dark:bg-[#F3EFE6] dark:text-[#161513]"
        >
          <House className="h-4 w-4" aria-hidden="true" />
          Back to FOLDEXC
        </a>
        <Link
          to="/markets"
          className="inline-flex items-center gap-2 rounded-full border border-[#DCD6C8] bg-[#EBE6DA] px-4 py-2 text-[13px] font-medium text-[#161513] transition-colors hover:border-[#1B4D2E] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:text-[#F2EFE9] dark:hover:border-[#4ADE80]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          View Markets
        </Link>
      </div>
    </div>
  );
}
