const urls = (process.env.WALLET_URLS ?? 'http://127.0.0.1:3000/graphql').split(
  ',',
);
async function request(query, variables = {}, index = 0) {
  const headers = { 'content-type': 'application/json' };
  if (process.env.WALLET_API_TOKEN)
    headers.authorization = 'Bearer ' + process.env.WALLET_API_TOKEN;
  const response = await fetch(urls[index % urls.length], {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error(response.status + ' ' + (await response.text()));
  return response.json();
}
const query = `query Wallet($name: String!) {
  user(name: $name) {
    name
    accounts {
      currency
      balance
      available
      transactions { amount createdAt }
    }
    monthlyStats {
      month
      income
      expense
      count
    }
  }
}`;
module.exports = { request, query };
