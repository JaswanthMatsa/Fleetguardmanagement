import type { ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { t, useLang } from '../lib/i18n';
import { useServer } from '../lib/wake';
import { FleetDiorama } from './FleetDiorama';
import { LanguageSwitch } from './LanguageSwitch';
import { ServerNotice } from './ServerNotice';

/** The frame around the pages a visitor sees before entering. */
export const FrontDoor = ({ title, children }: { title: string; children: ReactNode }) => {
  useLang();
  // A free server sleeps when nobody visits. Wake it as soon as this page opens, and say so if it takes a while.
  const { server, retry } = useServer();
  return (
    <main className="grid min-h-dvh items-center gap-6 p-5 sm:p-10 lg:grid-cols-[1fr_26rem] lg:p-14">
      <div className="flex min-w-0 flex-col self-stretch">
        <h1 className="flex items-center gap-2.5 text-3xl font-semibold leading-none"><ShieldCheck className="size-8 text-c1" /> FleetGuard</h1>
        <p className="display mt-8 hidden text-7xl font-semibold leading-[0.95] lg:block xl:text-8xl">{t('Everyone gets home.')}</p>
        <FleetDiorama className="mt-2 h-56 flex-1 sm:h-72 lg:h-auto lg:min-h-80" />
      </div>
      <div className="w-full max-w-md justify-self-center rounded-[2rem] bg-surface p-8 shadow-lift">
        <LanguageSwitch className="mb-6" />
        <h2 className="mb-5 text-2xl font-semibold">{t(title)}</h2>
        {children}
        <ServerNotice server={server} retry={retry} className="mt-4" />
      </div>
    </main>
  );
};
