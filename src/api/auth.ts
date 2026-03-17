// src/api/auth.ts

// Simulate an API call to fetch user data (replace with real logic later)
export const fetchUserProfile = async () => {
  // Replace with your backend API call, e.g., using fetch or axios
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      // Simulated user data
      const user = {
        id: 1,
        name: "John Doe",
        email: "johndoe@example.com",
      };

      // Simulate successful response
      resolve(user);

      // If there is an error, you can reject here
      // reject("Error fetching user profile");
    }, 1000);
  });
};