export interface SectionMeta {
  name: string;
  slug: string;
  path: string;
  tagline: string;
  description: string;
  topics: string[];
  group: 'Department' | 'Academics' | 'Campus' | 'Career' | 'Updates' | 'Resources';
}

export const SECTION_DEFS: SectionMeta[] = [
  {
    name: 'About',
    slug: 'about',
    path: '/about',
    tagline: 'Our purpose',
    description: "Discover the department's vision, mission, history, and academic philosophy.",
    topics: ['Vision', 'Mission', 'Program objectives', 'Milestones'],
    group: 'Department',
  },
  {
    name: 'HOD Desk',
    slug: 'hod-desk',
    path: '/hod-desk',
    tagline: 'Leadership & direction',
    description: 'Messages, qualifications, and academic priorities from department leadership.',
    topics: ['Message from the HOD', 'Academic priorities', 'Office contact'],
    group: 'Department',
  },
  {
    name: 'Faculty',
    slug: 'faculty',
    path: '/faculty',
    tagline: 'Meet our educators',
    description: 'Explore faculty profiles, higher education, research specializations, and contact details.',
    topics: ['Faculty directory', 'Qualifications', 'Specializations', 'Contact'],
    group: 'Department',
  },
  {
    name: 'Academics',
    slug: 'academics',
    path: '/academics',
    tagline: 'Learn with purpose',
    description: 'Explore curriculum, semester calendars, evaluation guidelines, and downloadable booklets.',
    topics: ['Curriculum', 'Academic calendar', 'Evaluation rubrics', 'PDF resources'],
    group: 'Academics',
  },
  {
    name: 'Infrastructure',
    slug: 'infrastructure',
    path: '/infrastructure',
    tagline: 'Spaces for discovery',
    description: 'Explore computer laboratories, GPU compute clusters, IoT studios, and learning facilities.',
    topics: ['Laboratories', 'Hardware specs', 'Research sandboxes'],
    group: 'Campus',
  },
  {
    name: 'Achievements',
    slug: 'achievements',
    path: '/achievements',
    tagline: 'Celebrating progress',
    description: 'Discover student hackathon wins, IEEE/ACM honors, and faculty milestones.',
    topics: ['Student achievements', 'Faculty awards', 'Competitions'],
    group: 'Campus',
  },
  {
    name: 'Events',
    slug: 'events',
    path: '/events',
    tagline: 'Beyond the classroom',
    description: 'Upcoming workshops, hackathons, tech talks, and student event registration.',
    topics: ['Workshops', 'Hackathons', 'Seminars', 'Registration'],
    group: 'Campus',
  },
  {
    name: 'Gallery',
    slug: 'gallery',
    path: '/gallery',
    tagline: 'Campus in focus',
    description: 'Explore campus highlights, demo day showcases, and lab orientation stories.',
    topics: ['Demo day', 'Lab tours', 'Workshops'],
    group: 'Campus',
  },
  {
    name: 'Placements',
    slug: 'placements',
    path: '/placements',
    tagline: 'Build your future',
    description: 'Placement statistics, summer internship cohorts, and training drives.',
    topics: ['Placement records', 'Internships', 'Recruiters', 'Training'],
    group: 'Career',
  },
  {
    name: 'Research',
    slug: 'research',
    path: '/research',
    tagline: 'Explore new frontiers',
    description: 'Research groups, publications, security labs, and faculty-mentored investigations.',
    topics: ['Research clusters', 'Publications', 'Labs'],
    group: 'Academics',
  },
  {
    name: 'Projects',
    slug: 'projects',
    path: '/projects',
    tagline: 'Ideas made real',
    description: 'Final-year student capstones, open-source builds, and software prototypes.',
    topics: ['Student capstones', 'Tech stack', 'Innovation'],
    group: 'Academics',
  },
  {
    name: 'Notices',
    slug: 'notices',
    path: '/notices',
    tagline: 'Stay informed',
    description: 'Official published notices, exam schedules, NOC windows, and department alerts.',
    topics: ['Announcements', 'Exam alerts', 'Deadlines'],
    group: 'Updates',
  },
  {
    name: 'Downloads',
    slug: 'downloads',
    path: '/downloads',
    tagline: 'Resource library',
    description: 'Official syllabus booklets, internship NOC templates, and uploaded academic files.',
    topics: ['Syllabus PDFs', 'Forms & NOC', 'Project guidelines'],
    group: 'Resources',
  },
  {
    name: 'Contact',
    slug: 'contact',
    path: '/contact',
    tagline: 'Connect with us',
    description: 'Department office location, office hours, FAQs, and direct online enquiry form.',
    topics: ['Department office', 'Enquiry form', 'FAQs'],
    group: 'Department',
  },
];

export const ALL_PUBLIC_PATHS: Array<{ name: string; path: string }> = [
  { name: 'Home', path: '/' },
  ...SECTION_DEFS.map((s) => ({ name: s.name, path: s.path })),
];

export function sectionPath(name: string): string {
  if (name === 'Home') return '/';
  if (name === 'Login') return '/login';
  if (name === 'Portal') return '/portal';
  const found = SECTION_DEFS.find((s) => s.name.toLowerCase() === name.toLowerCase());
  return found ? found.path : '/';
}

export function resolveLegacyHashToPath(hash: string): string | null {
  const clean = decodeURIComponent(hash.replace(/^#/, '').trim());
  if (!clean) return null;
  if (clean.toLowerCase() === 'home') return '/';
  if (clean.toLowerCase() === 'login') return '/login';
  if (clean.toLowerCase() === 'portal') return '/portal';
  const found = SECTION_DEFS.find(
    (s) => s.name.toLowerCase() === clean.toLowerCase() || s.slug === clean.toLowerCase()
  );
  return found ? found.path : null;
}

export function findSectionByPath(pathname: string): SectionMeta | undefined {
  return SECTION_DEFS.find((s) => s.path === pathname);
}
