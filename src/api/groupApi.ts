const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

export const getGroups = async () => {

    const response =
        await fetch(
            `${API_BASE_URL}/api/groups`
        );

    return response.json();
};