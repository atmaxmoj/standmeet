import { TasksSection } from '@/components/admin/sections/TasksSection';
import { titled } from '@/lib/page-metadata';

export const generateMetadata = titled('adminNav', 'section.tasks');

export default function AdminTasksPage() {
  return <TasksSection />;
}
