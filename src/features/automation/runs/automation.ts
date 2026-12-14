export type SearchMode = "FILTER" | "CODE";

export interface ProductFilter {

    category?: string;

    brand?: string;

    channel?: string;

    productCode?: string;

}

export interface Product {

    id: string;

    code: string;

    name: string;

    image: string;

    stock: number;

    selected: boolean;

}

export interface ProductConfiguration {

    id: string;

    expanded: boolean;

    searchMode: SearchMode;

    filters: ProductFilter;

    cachedProducts: Product[];

    selectedProducts: Product[];

    currentPage: number;

    pageSize: number;

}

export interface Consignment {

    id: string;

    expanded: boolean;

    checkoutType: string;

    airport: string;

    terminal: string;

    flightDate: string;

    products: ProductConfiguration[];

}

export interface Order {

    id: string;

    expanded: boolean;

    customer: string;

    paymentMode: string;

    consignments: Consignment[];

}

export interface AutomationRun {

    orders: Order[];

}