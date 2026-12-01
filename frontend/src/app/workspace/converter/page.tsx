import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function ConverterRedirectPage() {
  redirect('/workspace/studio?tab=converter');
}
