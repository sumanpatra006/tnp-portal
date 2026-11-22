// BullMQ queue names, shared by the API (producers) and the worker (consumers).
export const QUEUES = {
  system: 'system',
  email: 'email',
  pdf: 'pdf',
  export: 'export',
  import: 'import',
  billing: 'billing',
  drive: 'drive',
  offers: 'offers',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];
