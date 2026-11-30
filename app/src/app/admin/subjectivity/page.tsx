import { SubjectivitySection } from '@/components/admin/sections/SubjectivitySection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.subjectivity');

export default function AdminSubjectivityPage() {
  return <SubjectivitySection />;
}
