import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function ToolsRedirectPage() {
  redirect('/workspace/studio?tab=editor');
}
