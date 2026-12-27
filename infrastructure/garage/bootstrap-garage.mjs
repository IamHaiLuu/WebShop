/**
 * Idempotent Garage Single-Node Cluster & Private Bucket Bootstrapper
 * Uses Garage Admin HTTP API v1 (:3903) to:
 * 1. Assign single-node layout if not yet configured
 * 2. Import dedicated non-admin application S3 key (S3_ACCESS_KEY / S3_SECRET_KEY)
 * 3. Create private buckets (product-images, category-images, user-avatars, documents)
 * 4. Grant least-privilege read/write access on those buckets to the application S3 key
 */

const adminEndpoint = (process.env.GARAGE_ADMIN_ENDPOINT || 'http://127.0.0.1:3903').replace(
    /\/$/,
    '',
);
const adminToken = process.env.GARAGE_ADMIN_TOKEN;
const accessKeyId = process.env.S3_ACCESS_KEY;
const secretAccessKey = process.env.S3_SECRET_KEY;

const buckets = [
    process.env.S3_BUCKET_PRODUCTS || 'product-images',
    process.env.S3_BUCKET_CATEGORIES || 'category-images',
    process.env.S3_BUCKET_AVATARS || 'user-avatars',
    process.env.S3_BUCKET_DOCUMENTS || 'documents',
];

if (!adminToken || !accessKeyId || !secretAccessKey) {
    console.error(
        'Missing GARAGE_ADMIN_TOKEN, S3_ACCESS_KEY, or S3_SECRET_KEY environment variables.',
    );
    process.exit(1);
}

async function garageAdminRequest(method, path, body) {
    const res = await fetch(`${adminEndpoint}${path}`, {
        method,
        headers: {
            Authorization: `Bearer ${adminToken}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch {
        json = { raw: text };
    }
    return { ok: res.ok, status: res.status, data: json };
}

async function main() {
    // 1. Wait for Garage Admin API readiness
    let statusRes = null;
    for (let i = 0; i < 15; i++) {
        try {
            statusRes = await garageAdminRequest('GET', '/v1/status');
            if (statusRes.ok) break;
        } catch {
            // retry
        }
        await new Promise((r) => setTimeout(r, 1000));
    }

    if (!statusRes || !statusRes.ok) {
        throw new Error(
            `Garage Admin API not reachable at ${adminEndpoint}: ${JSON.stringify(statusRes)}`,
        );
    }

    const nodeId = statusRes.data.node;
    const layoutRes = await garageAdminRequest('GET', '/v1/layout');
    if (!layoutRes.ok) {
        throw new Error(`Failed to inspect Garage layout: ${JSON.stringify(layoutRes)}`);
    }

    const currentRoles = layoutRes.data.roles || [];
    const hasAssignedRole = currentRoles.some((r) => r.id === nodeId && r.capacity > 0);
    if (!hasAssignedRole) {
        const stageRes = await garageAdminRequest('POST', '/v1/layout', [
            {
                id: nodeId,
                zone: 'dc1',
                capacity: 10 * 1024 * 1024 * 1024, // 10 GB logical weight for single-node
                tags: ['webshop-single-node'],
            },
        ]);
        if (!stageRes.ok) {
            throw new Error(`Failed to stage Garage layout: ${JSON.stringify(stageRes)}`);
        }
        const nextVersion = (layoutRes.data.version || 0) + 1;
        const applyRes = await garageAdminRequest('POST', '/v1/layout/apply', {
            version: nextVersion,
        });
        if (!applyRes.ok) {
            throw new Error(
                `Failed to apply Garage layout v${nextVersion}: ${JSON.stringify(applyRes)}`,
            );
        }
        console.log(`Configured Garage single-node layout (version ${nextVersion}).`);
    } else {
        console.log('Garage single-node layout already active.');
    }

    // 2. Ensure dedicated non-admin application S3 key exists
    const keyCheck = await garageAdminRequest(
        'GET',
        `/v1/key?id=${encodeURIComponent(accessKeyId)}`,
    );
    if (!keyCheck.ok) {
        const importRes = await garageAdminRequest('POST', '/v1/key/import', {
            accessKeyId,
            secretAccessKey,
            name: 'webshop-app-key',
        });
        if (!importRes.ok) {
            throw new Error(`Failed to import S3 application key: ${JSON.stringify(importRes)}`);
        }
        console.log('Imported dedicated non-admin S3 application key.');
    } else {
        console.log('Dedicated non-admin S3 application key already present.');
    }

    // 3. Ensure all 4 private buckets exist & grant read/write to application key
    const listBuckets = await garageAdminRequest('GET', '/v1/bucket?list');
    const existingBuckets = Array.isArray(listBuckets.data) ? listBuckets.data : [];

    for (const bucketName of buckets) {
        let bucketRecord = existingBuckets.find(
            (b) => Array.isArray(b.globalAliases) && b.globalAliases.includes(bucketName),
        );
        let bucketId = bucketRecord ? bucketRecord.id : null;

        if (!bucketId) {
            const createRes = await garageAdminRequest('POST', '/v1/bucket', {
                globalAlias: bucketName,
            });
            if (!createRes.ok) {
                throw new Error(
                    `Failed to create Garage bucket "${bucketName}": ${JSON.stringify(createRes)}`,
                );
            }
            bucketId = createRes.data.id;
            console.log(`Created private Garage bucket: ${bucketName}`);
        }

        const allowRes = await garageAdminRequest('POST', '/v1/bucket/allow', {
            bucketId,
            accessKeyId,
            permissions: {
                read: true,
                write: true,
                owner: false,
            },
        });
        if (!allowRes.ok) {
            throw new Error(
                `Failed to grant permissions on bucket "${bucketName}": ${JSON.stringify(allowRes)}`,
            );
        }
    }

    console.log(`Garage bootstrap verified (${buckets.join(', ')}).`);
}

main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
});
