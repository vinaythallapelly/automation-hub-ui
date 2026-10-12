const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

export const getPromotions = async () => {

    const response =
        await fetch(
            `${API_BASE_URL}/api/promotions`
        );

    return response.json();
};