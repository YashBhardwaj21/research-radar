import { getNeo4jDriver } from '../config/neo4j';

export async function setupNeo4jConstraints() {
  const driver = getNeo4jDriver();
  const session = driver.session();

  try {
    // Create uniqueness constraints for nodes
    const constraints = [
      'CREATE CONSTRAINT paper_id IF NOT EXISTS FOR (p:Paper) REQUIRE p.id IS UNIQUE',
      'CREATE CONSTRAINT author_name IF NOT EXISTS FOR (a:Author) REQUIRE a.name IS UNIQUE',
      'CREATE CONSTRAINT method_name IF NOT EXISTS FOR (m:Method) REQUIRE m.name IS UNIQUE',
      'CREATE CONSTRAINT dataset_name IF NOT EXISTS FOR (d:Dataset) REQUIRE d.name IS UNIQUE',
      'CREATE CONSTRAINT metric_name IF NOT EXISTS FOR (met:Metric) REQUIRE met.name IS UNIQUE',
    ];

    for (const query of constraints) {
      await session.run(query);
    }
    console.log('Neo4j constraints successfully initialized.');
  } catch (error) {
    console.error('Error setting up Neo4j constraints:', error);
  } finally {
    await session.close();
  }
}
