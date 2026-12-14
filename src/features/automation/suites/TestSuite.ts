export interface TestParameter {
  name: string;
  type: string;
  required: boolean;
  multiple: boolean;
}

export interface TestSuite {
  id: string;
  name: string;
  category: string;
  description: string;
  enabled: boolean;
  version: string;
  parameters: TestParameter[];
  steps: string[];
}