// All portfolio content lives here. Edit this file to update the site.
const PROFILE = {
  name: "Jay Chouksey",
  role: "Java Backend Developer",
  location: "Pune, India",
  email: "jay.chouksey99@gmail.com",
  phone: "+91 8770994162",
  linkedin: "https://www.linkedin.com/in/jay-chouksey-023793228",
  summary: "Java Backend Developer with 2+ years of experience building REST APIs and backend services using Java, Spring Boot, Spring Security, Hibernate/JPA and PostgreSQL. Experienced in Google Calendar, Google Meet and Zoho Recruit integrations, scheduled slot allocation jobs, AWS Lambda migration and JWT/OAuth 2.0 security.",
  resumeFile: "Jay-Chouksey-Resume.pdf",
  // Fill these in to show the links. Empty strings stay hidden.
  github: "",
  certificateUrl: "https://www.credly.com/badges/6f9f9ab4-3640-4fcb-83fc-4228f9f97e45",
  projectLinks: { inventory: "", socio: "" }
};

const ROUNDS = [
  {
    id: "arsenal", title: "Arsenal", subtitle: "Technical skills",
    items: [
      { tag: "LANGUAGES", title: "Languages", text: "Java (11, 17, 21, 25), SQL" },
      { tag: "SPRING", title: "Frameworks", text: "Spring Boot (3.x, 4.x), Spring Security, Spring Data JPA, Hibernate, Spring Scheduling" },
      { tag: "SECURITY", title: "Security", text: "JWT, OAuth 2.0 (Google OAuth), Role-Based Access Control (RBAC)" },
      { tag: "DATABASES", title: "Databases", text: "PostgreSQL, MySQL, Liquibase, Database Schema Design, Query Optimization" },
      { tag: "APIs", title: "APIs & Integrations", text: "RESTful API Design, Swagger/OpenAPI, Webhooks, Google Calendar API, Google Meet API, Zoho Recruit API, Cloudinary, JavaMailSender" },
      { tag: "CLOUD", title: "Cloud & Tools", text: "AWS Lambda, API Gateway, EventBridge, Git, GitHub, Maven, Postman, IntelliJ IDEA" },
      { tag: "AI", title: "AI Tools", text: "Claude, Cursor" },
      { tag: "FRONTEND", title: "Frontend", text: "HTML, CSS, JavaScript, React" }
    ]
  },
  {
    id: "campaign", title: "Campaign", subtitle: "Professional experience",
    items: [
      { tag: "BOOKING", title: "Coditas · Slotify (Jul 2025 – Present)", text: "Associate Software Engineer. Built REST APIs in Java and Spring Boot for interview booking, rescheduling and cancellation workflows." },
      { tag: "MEET", title: "Coditas · Calendar & Meet", text: "Integrated Google Calendar and Meet APIs to auto-create and update interview invites and Meet links." },
      { tag: "ZOHO", title: "Coditas · Zoho Recruit sync", text: "Built webhook endpoints that sync candidates, job openings and interviews into Slotify." },
      { tag: "ALGORITHM", title: "Coditas · Slot allocation", text: "Designed and implemented an algorithm where a background cron job scores each job opening on multiple parameters and assigns free panel slots in score order." },
      { tag: "LAMBDA", title: "Coditas · Cloud migration", text: "Migrated the backend from on-premises Tomcat to AWS Lambda, using API Gateway and EventBridge." },
      { tag: "JAVA 25", title: "Coditas · Java upgrade", text: "Migrated the codebase from Java 11 to Java 25, upgrading dependencies and fixing compatibility issues." },
      { tag: "REST", title: "Brandsmashers (Jul 2024 – Jul 2025)", text: "Java Developer. Developed RESTful APIs using Java and Spring Boot for features consumed by the web frontend." },
      { tag: "REACT", title: "Brandsmashers · React integration", text: "Integrated React frontend components with Spring Boot services, handling API contracts and data flow." }
    ]
  },
  {
    id: "ops", title: "Operations", subtitle: "Key projects",
    items: [
      { tag: "INVENTORY", link: "inventory", title: "Inventory Management System", text: "Java, Spring Boot, PostgreSQL. Built backend APIs for a multi-factory manufacturing platform: orders, production, stock requests and tools." },
      { tag: "RBAC x7", title: "Inventory · Access control", text: "Implemented 7-level RBAC with JWT and Spring Security to restrict each endpoint by role." },
      { tag: "UPLOADS", title: "Inventory · Integrations", text: "Integrated Cloudinary media uploads and JavaMailSender emails; used Ngrok for early iOS API integration." },
      { tag: "SOCIOAPP", link: "socio", title: "SocioApp – Moderated social platform", text: "Java, Spring Boot, MySQL. Built a posting and commenting backend where every post needs moderator approval before going public." },
      { tag: "ROLES", title: "SocioApp · Moderation", text: "Implemented Admin, Moderator and User roles; approval publishes a post and rejection keeps it hidden." }
    ]
  },
  {
    id: "intel", title: "Intel", subtitle: "Education & certification",
    items: [
      { tag: "B.TECH", title: "B.Tech CSE (2020 – 2024)", text: "Sagar Institute of Research and Technology, Bhopal. CGPA 8.60." },
      { tag: "SCHOOL", title: "Schooling (2018 – 2020)", text: "Graphite Higher Secondary School, Bhopal. 12th (CBSE) 83.6%, 10th (CBSE) 85.4%." },
      { tag: "CERTIFIED", cert: true, title: "Claude Certified Architect – Foundations", text: "Anthropic, Dec 2026." }
    ]
  }
];
