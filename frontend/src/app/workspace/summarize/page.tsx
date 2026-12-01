import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function SummarizeRedirectPage() {
  redirect('/workspace/summarize-translate?mode=summarize');
}
