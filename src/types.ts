export interface Exam {
  id: string;
  subject: string;
  date: string; // ISO Date String: yyyy-MM-ddThh:mm
  notes: string;
  userId: string;
  createdAt: string; // ISO String
  updatedAt: string; // ISO String
}

export interface Task {
  id: string;
  title: string;
  examId: string;
  completed: boolean;
  duration: number; // in minutes
  userId: string;
  createdAt: string; // ISO String
  updatedAt: string; // ISO String
}

export interface CustomAlert {
  id: string;
  examId: string;
  message: string;
  triggeredAt: string; // ISO datetime when this alert will go off
  minutesBefore: number; // Minutes before exam to alert
  triggered: boolean;
}
