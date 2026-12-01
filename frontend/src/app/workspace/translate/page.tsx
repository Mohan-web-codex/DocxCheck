import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function TranslateRedirectPage() {
  redirect('/workspace/summarize-translate?mode=translate');
}
