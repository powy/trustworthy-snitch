export type CurrentUser = Readonly<{
  id: string;
  name: string;
  title: string | null;
  role: 'admin' | 'member';
  organization: Readonly<{ id: string; name: string; language: 'fr' }>;
}>;
