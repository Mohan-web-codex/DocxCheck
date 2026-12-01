import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function ExcelRedirectPage() {
  redirect('/workspace/studio?tab=excel');
}
