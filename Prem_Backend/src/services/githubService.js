const API = process.env.GITHUB_API_BASE_URL || "https://api.github.com";

async function githubRequest(endpoint) {
  const token = process.env.GITHUB_TOKEN;

  if (!token) {
    throw new Error("GITHUB_TOKEN is not configured");
  }

  const response = await fetch(API + endpoint, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28"
    }
  });

  if (!response.ok) {
    throw new Error("GitHub API error: " + response.status);
  }

  return response.json();
}

export function listGitHubRepos() {
  return githubRequest("/user/repos?per_page=100&sort=updated");
}

export function listGitHubIssues(owner, repo) {
  if (!/^[a-zA-Z0-9_.-]+$/.test(owner) ||
      !/^[a-zA-Z0-9_.-]+$/.test(repo)) {
    throw new Error("Invalid GitHub owner or repository");
  }

  return githubRequest(
    "/repos/" + encodeURIComponent(owner) + "/" +
    encodeURIComponent(repo) + "/issues?state=all&per_page=100"
  );
}
