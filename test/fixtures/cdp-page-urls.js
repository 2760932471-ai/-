// Shared cases for the form, server and extension. No requests to these sites are made.
export const acceptedCdpPages=[
 'https://dmp.taobao.com/index_new.html#!/compete/market-rank',
 'https://cdp.example/#/audiences/preview',
 'https://cdp.example/#!/audiences/preview/',
 'https://cdp.example/#!/',
 'https://cdp.example/preview',
 'http://localhost:9001/#!/audiences/preview',
 'http://127.0.0.1:9001/#/audiences/preview',
 'http://[::1]:9001/preview'
];

export const rejectedCdpPages=[
 ['http://cdp.example/#!/audiences/preview',/HTTPS/],
 ['javascript:alert(1)',/HTTPS/],
 ['https://someone:secret@cdp.example/#!/preview',/账号、密码/],
 ['https://cdp.example/preview?token=secret#!/preview',/查询参数/],
 ['https://cdp.example/#/preview?token=secret',/页面片段/],
 ['https://cdp.example/#!/preview?token=secret',/页面片段/],
 ['https://cdp.example/#!/preview%3Ftoken=secret',/页面片段/],
 ['https://cdp.example/#access_token=secret',/页面片段/],
 ['https://cdp.example/#!//preview',/页面片段/],
 ['https://cdp.example/#//preview',/页面片段/]
];
