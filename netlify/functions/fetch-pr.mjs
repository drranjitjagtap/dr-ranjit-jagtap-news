

export default async (request) => {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Content-Type": "application/json"
  };

  if (request.method === "OPTIONS") {
    return new Response(null, {
      headers: {
        ...corsHeaders,
        "Access-Control-Allow-Methods": "GET, OPTIONS"
      }
    });
  }

  try {
    const requestUrl = new URL(request.url);
    const articleUrl = requestUrl.searchParams.get("url");

    if (!articleUrl) {
      throw new Error("Article URL is required");
    }

    const parsedUrl = new URL(articleUrl);

    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      throw new Error("Invalid URL");
    }

    const response = await fetch(parsedUrl.href, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; NewsFetcher/1.0)",
        "Accept": "text/html"
      },
      signal: AbortSignal.timeout(12000)
    });

    if (!response.ok) {
      throw new Error("Publisher website could not be accessed");
    }

    const html = await response.text();

    const getMeta = (property) => {
      const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const patterns = [
        new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)`, "i"),
        new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["']`, "i")
      ];

      for (const pattern of patterns) {
        const match = html.match(pattern);
        if (match) return decode(match[1]);
      }
      return "";
    };

    const decode = (value) =>
      value.replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .trim();

    const jsonMatch = html.match(
      /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i
    );

    let article = {};

    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[1]);
        const items = Array.isArray(parsed) ? parsed : [parsed];
        article = items.find(x =>
          /Article|NewsArticle|ReportageNewsArticle/i.test(
            JSON.stringify(x["@type"] || "")
          )
        ) || {};
      } catch {}
    }

    const author = typeof article.author === "string"
      ? article.author
      : article.author?.name || "";

    const image = typeof article.image === "string"
      ? article.image
      : Array.isArray(article.image)
        ? article.image[0]?.url || article.image[0]
        : article.image?.url || "";

    const result = {
      title: article.headline || getMeta("og:title") ||
        getMeta("twitter:title"),
      description: article.description || getMeta("og:description") ||
        getMeta("description"),
      image: image || getMeta("og:image") ||
        getMeta("twitter:image"),
      author: author || getMeta("author"),
      publishedAt: article.datePublished || getMeta("article:published_time"),
      publisher: article.publisher?.name || getMeta("og:site_name"),
      canonicalUrl: getMeta("og:url") || parsedUrl.href
    };

    if (result.image) {
      result.image = new URL(result.image, parsedUrl.href).href;
    }

    return new Response(JSON.stringify(result), {
      headers: corsHeaders
    });

  } catch (error) {
    return new Response(JSON.stringify({
      error: error.message
    }), {
      status: 400,
      headers: corsHeaders
    });
  }
};
