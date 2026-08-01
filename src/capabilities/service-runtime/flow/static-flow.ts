import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { INestApplication } from '@nestjs/common';

   
                                                                      
  
                                                                        
                                                                            
                                                                             
                                                                          
                                                   
   
export function installFlowPage(app: INestApplication): void {
  const directory = flowDirectory();

  if (directory === null) {
    return;
  }

  app.use('/flow', express.static(directory, { redirect: false }));

  app.use('/flow', (request: Request, response: Response, next: NextFunction) => {
    if (request.method !== 'GET') {
      next();
      return;
    }

    if (request.path.includes('.')) {
      next();
      return;
    }

    response.sendFile(join(directory, 'index.html'));
  });
}

   
                                             
  
                                                                         
                                                                             
                                                                              
                                                                          
              
   
function flowDirectory(): string | null {
  const candidates = [
    join(__dirname, '..', '..', '..', 'web'),
    join(process.cwd(), 'dist', 'web'),
    join(__dirname, '..', '..', '..', '..', 'dist', 'web'),
  ];

  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'index.html'))) {
      return candidate;
    }
  }

  return null;
}
