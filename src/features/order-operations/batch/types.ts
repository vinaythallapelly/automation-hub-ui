export interface Consignment {
  id: number;
  checkoutType: string;
  deliveryModes: string[];
  autoPickProducts: boolean;
  selectedProducts: string[];
}

export interface Order {
  id: number;
  customer: string;
  paymentMode: string;
 consignmentCount: number;
  consignments: Consignment[];
}